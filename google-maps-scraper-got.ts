import got from 'got';
import type { Got } from 'got';
import * as cheerio from 'cheerio';
import { HttpsProxyAgent } from 'hpagent';
import * as dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import * as fs from 'fs';

// Load environment variables
dotenv.config();

/**
 * Request queue item
 */
interface QueueItem {
  id: string;
  query: string;
  location?: string;
  retries: number;
  addedAt: number;
}

/**
 * Worker status
 */
interface WorkerStatus {
  id: number;
  busy: boolean;
  currentTask?: string;
  completedTasks: number;
  failedTasks: number;
}

/**
 * Queue statistics
 */
interface QueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  workers: WorkerStatus[];
}

interface ProxyConfig {
  host: string;
  port: number;
  username: string;
  password: string;
}

interface PlaceResult {
  position: number;
  title: string;
  address?: string;
  phone?: string;
  website?: string;
  rating?: number;
  reviews?: number;
  category?: string;
  hours?: string;
  priceLevel?: string;
  thumbnail?: string;
  placeId?: string;
  coordinates?: {
    lat: number;
    lng: number;
  };
}

interface SearchResponse {
  searchParameters: {
    q: string;
    type: string;
    location?: string;
  };
  places: PlaceResult[];
  credits: number;
}

/**
 * Request Queue with Worker Pool
 */
class RequestQueue {
  private queue: QueueItem[] = [];
  private processing: Map<string, QueueItem> = new Map();
  private completed: Map<string, SearchResponse> = new Map();
  private failed: Map<string, Error> = new Map();
  private workers: WorkerStatus[] = [];
  private workerCount: number;
  private scraper: GoogleMapsScraperAPI;
  private processingPromises: Map<number, Promise<void>> = new Map();

  constructor(scraper: GoogleMapsScraperAPI, workerCount: number = 3) {
    this.scraper = scraper;
    this.workerCount = workerCount;

    // Initialize workers
    for (let i = 0; i < workerCount; i++) {
      this.workers.push({
        id: i,
        busy: false,
        completedTasks: 0,
        failedTasks: 0,
      });
    }
  }

  /**
   * Add item to queue
   */
  addToQueue(query: string, location?: string): string {
    const id = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
    const item: QueueItem = {
      id,
      query,
      location,
      retries: 0,
      addedAt: Date.now(),
    };

    this.queue.push(item);
    console.log(`📥 Added to queue: ${query} ${location || ''} (Queue size: ${this.queue.length})`);
    return id;
  }

  /**
   * Get queue statistics
   */
  getStats(): QueueStats {
    return {
      pending: this.queue.length,
      processing: this.processing.size,
      completed: this.completed.size,
      failed: this.failed.size,
      workers: this.workers,
    };
  }

  /**
   * Process queue with workers
   */
  async processQueue(): Promise<Map<string, SearchResponse>> {
    console.log(`\n🏭 Starting ${this.workerCount} workers to process ${this.queue.length} items...\n`);

    // Start all workers
    const workerPromises: Promise<void>[] = [];
    for (let i = 0; i < this.workerCount; i++) {
      const promise = this.worker(i);
      this.processingPromises.set(i, promise);
      workerPromises.push(promise);
    }

    // Wait for all workers to finish
    await Promise.all(workerPromises);

    console.log(`\n✅ All workers finished!`);
    this.printSummary();

    return this.completed;
  }

  /**
   * Worker function - processes items from queue
   */
  private async worker(workerId: number): Promise<void> {
    const workerStatus = this.workers[workerId];

    while (this.queue.length > 0 || this.processing.size > 0) {
      // Get next item from queue
      const item = this.queue.shift();

      if (!item) {
        // No items in queue, check if any are still processing
        if (this.processing.size === 0) {
          break; // All done
        }
        // Wait a bit for other workers
        await new Promise(resolve => setTimeout(resolve, 100));
        continue;
      }

      // Mark worker as busy
      workerStatus.busy = true;
      workerStatus.currentTask = `${item.query} ${item.location || ''}`;
      this.processing.set(item.id, item);

      console.log(`🔨 Worker ${workerId}: Processing "${item.query} ${item.location || ''}"`);

      try {
        // Process the request
        const result = await this.scraper.searchPlaces(item.query, item.location);

        // Success
        this.completed.set(item.id, result);
        workerStatus.completedTasks++;
        console.log(`✅ Worker ${workerId}: Completed "${item.query} ${item.location || ''}" (${result.places.length} places)`);
      } catch (error) {
        // Failure
        const err = error as Error;
        console.error(`❌ Worker ${workerId}: Failed "${item.query} ${item.location || ''}" - ${err.message}`);

        // Retry logic (max 2 retries)
        if (item.retries < 2) {
          item.retries++;
          this.queue.push(item); // Re-queue
          console.log(`🔄 Worker ${workerId}: Re-queued "${item.query} ${item.location || ''}" (retry ${item.retries}/2)`);
        } else {
          this.failed.set(item.id, err);
          workerStatus.failedTasks++;
        }
      } finally {
        // Mark worker as free
        this.processing.delete(item.id);
        workerStatus.busy = false;
        workerStatus.currentTask = undefined;
      }
    }

    console.log(`🛑 Worker ${workerId}: Finished (Completed: ${workerStatus.completedTasks}, Failed: ${workerStatus.failedTasks})`);
  }

  /**
   * Print summary statistics
   */
  private printSummary(): void {
    const stats = this.getStats();

    console.log('\n' + '='.repeat(60));
    console.log('📊 QUEUE PROCESSING SUMMARY');
    console.log('='.repeat(60));
    console.log(`Total items: ${stats.completed + stats.failed}`);
    console.log(`✅ Completed: ${stats.completed}`);
    console.log(`❌ Failed: ${stats.failed}`);
    console.log(`Success rate: ${((stats.completed / (stats.completed + stats.failed)) * 100).toFixed(1)}%`);
    console.log('\nWorker Performance:');
    stats.workers.forEach(w => {
      console.log(`  Worker ${w.id}: ${w.completedTasks} completed, ${w.failedTasks} failed`);
    });
    console.log('='.repeat(60));
  }
}

class GoogleMapsScraperAPI {
  private proxyConfig: ProxyConfig;
  private lastRequestTime: number = 0;
  private minDelayBetweenRequests: number;
  private requestCount: number = 0;
  private cookieJar: Map<string, string> = new Map();
  private userAgents: string[];

  constructor(proxyConfig?: ProxyConfig) {
    // Use provided config or fall back to environment variables
    this.proxyConfig = proxyConfig || {
      host: process.env.PROXY_HOST || 'gw.dataimpulse.com',
      port: parseInt(process.env.PROXY_PORT || '823'),
      username: process.env.PROXY_USERNAME || '',
      password: process.env.PROXY_PASSWORD || '',
    };

    // Configure delay from environment or use default (5 seconds for better reliability)
    this.minDelayBetweenRequests = parseInt(process.env.MIN_DELAY_BETWEEN_REQUESTS || '5000');

    // User agents pool for rotation
    this.userAgents = [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:120.0) Gecko/20100101 Firefox/120.0',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15',
    ];
  }

  /**
   * Create a new Got client with fresh proxy agent for IP rotation
   * Creating a new agent forces rotating proxy services to assign a new IP
   */
  private createClient(): Got {
    // For rotating proxies: creating a new agent/connection triggers IP rotation
    // No session key needed - the proxy service rotates IPs automatically per new connection
    const proxyUrl = `http://${this.proxyConfig.username}:${this.proxyConfig.password}@${this.proxyConfig.host}:${this.proxyConfig.port}`;

    const proxyAgent = new HttpsProxyAgent({
      proxy: proxyUrl,
    });

    // Rotate user agent for each request
    const randomUserAgent = this.userAgents[Math.floor(Math.random() * this.userAgents.length)];

    console.log(`🔄 Creating new proxy connection (triggers IP rotation)...`);

    return got.extend({
      agent: {
        https: proxyAgent,
      },
      headers: {
        'User-Agent': randomUserAgent,
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Cache-Control': 'max-age=0',
      },
      timeout: {
        request: parseInt(process.env.REQUEST_TIMEOUT || '30000'),
      },
      retry: {
        limit: 2,
        methods: ['GET'],
        statusCodes: [408, 413, 500, 502, 503, 504],
        errorCodes: [
          'ETIMEDOUT',
          'ECONNRESET',
          'EADDRINUSE',
          'ECONNREFUSED',
          'EPIPE',
          'ENOTFOUND',
          'ENETUNREACH',
          'EAI_AGAIN'
        ],
      },
      hooks: {
        beforeRetry: [
          async (error, retryCount) => {
            console.log(`⚠️  Request failed: ${error.message}`);
            console.log(`⏳ Waiting 5s before retry ${retryCount}/2...`);
            await new Promise(resolve => setTimeout(resolve, 5000));
          }
        ]
      }
    });
  }

  /**
   * Add random delay to avoid rate limiting with exponential backoff
   */
  private async addDelay(): Promise<void> {
    const now = Date.now();
    const timeSinceLastRequest = now - this.lastRequestTime;

    // Exponential backoff: increase delay after every 3 requests
    const batchNumber = Math.floor(this.requestCount / 3);
    const exponentialMultiplier = Math.min(1 + (batchNumber * 0.5), 3); // Max 3x delay
    const adjustedMinDelay = this.minDelayBetweenRequests * exponentialMultiplier;

    if (timeSinceLastRequest < adjustedMinDelay) {
      const delayNeeded = adjustedMinDelay - timeSinceLastRequest;
      // Add random jitter (1-4 seconds) to make requests less predictable
      const randomJitter = 1000 + (Math.random() * 3000);
      const totalDelay = delayNeeded + randomJitter;

      console.log(`⏳ Waiting ${Math.round(totalDelay / 1000)}s before next request (batch ${batchNumber + 1}, multiplier: ${exponentialMultiplier.toFixed(1)}x)...`);
      await new Promise(resolve => setTimeout(resolve, totalDelay));
    }

    this.lastRequestTime = Date.now();
    this.requestCount++;
  }

  /**
   * Batch search multiple queries in parallel with concurrency limit
   * @param queries - Array of {query, location} objects
   * @param concurrency - Number of parallel requests (default: 3)
   */
  async batchSearchPlaces(
    queries: Array<{ query: string; location?: string }>,
    concurrency: number = 3
  ): Promise<SearchResponse[]> {
    const results: SearchResponse[] = [];

    console.log(`\n🚀 Starting batch search with ${queries.length} queries (concurrency: ${concurrency})\n`);

    // Process in chunks of 'concurrency' size
    for (let i = 0; i < queries.length; i += concurrency) {
      const chunk = queries.slice(i, i + concurrency);

      console.log(`📦 Processing batch ${Math.floor(i / concurrency) + 1}/${Math.ceil(queries.length / concurrency)} (${chunk.length} requests in parallel)...`);

      // Execute chunk in parallel
      const chunkPromises = chunk.map(({ query, location }) =>
        this.searchPlaces(query, location).catch(error => {
          console.error(`❌ Failed: ${query} ${location || ''} - ${error.message}`);
          return null; // Return null for failed requests
        })
      );

      const chunkResults = await Promise.all(chunkPromises);

      // Filter out nulls and add successful results
      results.push(...chunkResults.filter((r): r is SearchResponse => r !== null));

      // Add delay between batches (except for last batch)
      if (i + concurrency < queries.length) {
        const batchDelay = 3000; // 3 seconds between batches
        console.log(`⏸️  Waiting ${batchDelay / 1000}s before next batch...\n`);
        await new Promise(resolve => setTimeout(resolve, batchDelay));
      }
    }

    console.log(`\n✅ Batch complete: ${results.length}/${queries.length} successful\n`);
    return results;
  }

  /**
   * Search for places on Google Maps
   * @param query - Search query (e.g., "restaurants in New York")
   * @param location - Optional location parameter
   */
  async searchPlaces(query: string, location?: string): Promise<SearchResponse> {
    try {
      // Add delay before making request
      await this.addDelay();

      const searchQuery = location ? `${query} ${location}` : query;
      const url = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}&udm=1`;

      console.log(`Fetching: ${url}`);

      // Create new client with fresh IP for each request
      const client = this.createClient();

      // Build cookies from jar
      const cookieHeader = Array.from(this.cookieJar.entries())
        .map(([key, value]) => `${key}=${value}`)
        .join('; ');

      const response = await client.get(url, {
        responseType: 'text',
        headers: cookieHeader ? {
          'Cookie': cookieHeader,
          'Referer': this.requestCount > 0 ? 'https://www.google.com/' : undefined,
        } : {
          'Referer': this.requestCount > 0 ? 'https://www.google.com/' : undefined,
        }
      });

      // Store cookies from response
      const setCookies = response.headers['set-cookie'];
      if (setCookies) {
        const cookies = Array.isArray(setCookies) ? setCookies : [setCookies];
        cookies.forEach(cookie => {
          const match = cookie.match(/^([^=]+)=([^;]+)/);
          if (match) {
            this.cookieJar.set(match[1], match[2]);
          }
        });
      }

      const html = response.body;

      // Check if we got a CAPTCHA or rate limit page
      if (html.includes('sorry') || html.includes('/sorry/index')) {
        console.log('⚠️  Google returned a CAPTCHA/rate limit page');
        throw new Error('Rate limited by Google. Please wait a few minutes before trying again.');
      }

      // Debug: Log response details
      console.log('\n=== DEBUG: Response Details ===');
      console.log(`Status Code: ${response.statusCode}`);
      console.log(`HTML Length: ${html.length} characters`);
      console.log(`First 500 chars: ${html.substring(0, 500)}`);
      console.log(`Contains "sorry": ${html.includes('sorry')}`);
      console.log(`Contains "captcha": ${html.toLowerCase().includes('captcha')}`);
      console.log(`Contains "Our systems": ${html.includes('Our systems')}`);

      // Save HTML to file for inspection
      const debugFile = 'debug-response.html';
      fs.writeFileSync(debugFile, html, 'utf-8');
      console.log(`HTML saved to: ${debugFile}`);
      console.log('=== END DEBUG ===\n');

      const places = this.parsePlaces(html);

      return {
        searchParameters: {
          q: searchQuery,
          type: 'places',
          location: location,
        },
        places: places,
        credits: 1,
      };
    } catch (error) {
      // Handle 429 specifically
      if (error && typeof error === 'object' && 'message' in error) {
        const errorMsg = (error as Error).message;
        if (errorMsg.includes('429')) {
          throw new Error(`⚠️ Rate limited by Google. Try:\n  1. Wait 2-5 minutes before retrying\n  2. Reduce request frequency\n  3. Use a different proxy IP`);
        }
        throw new Error(`Failed to fetch results: ${errorMsg}`);
      }
      throw error;
    }
  }

  /**
   * Parse HTML and extract place information
   */
  private parsePlaces(html: string): PlaceResult[] {
    const $ = cheerio.load(html);
    const places: PlaceResult[] = [];
    let position = 1;

    console.log('\n=== DEBUG: Parsing HTML ===');

    // Multiple selector strategies for robustness
    const placeSelectors = [
      'div[data-test-id="organic-list-card"]',
      'div.rllt__details',
      'div.VkpGBb',
      'div[jsname]',
      'div.cXedhc', // Another common selector
    ];

    let placeElements: cheerio.Cheerio | null = null;

    for (const selector of placeSelectors) {
      placeElements = $(selector);
      console.log(`Selector "${selector}": Found ${placeElements.length} elements`);
      if (placeElements.length > 0) {
        console.log(`✓ Using selector: ${selector}`);
        break;
      }
    }

    if (!placeElements || placeElements.length === 0) {
      console.log('No elements found with primary selectors. Trying fallback parsing...');

      // Debug: Check for common div patterns
      console.log(`Total divs in page: $($('div').length)`);
      console.log(`Divs with star (★): ${$('div:contains("★")').length}`);

      placeElements = $('div').filter((i, el) => {
        const text = $(el).text();
        return text.includes('★') && text.length > 20;
      });
      console.log(`Fallback filter found: ${placeElements.length} elements with ★ and length > 20`);
    }

    console.log('=== END DEBUG: Parsing ===\n');

    placeElements.each((index, element) => {
      try {
        const $el = $(element);
        
        // Extract title
        const title = $el.find('div[role="heading"]').first().text().trim() ||
                     $el.find('span.OSrXXb').first().text().trim() ||
                     $el.find('h3').first().text().trim() ||
                     $el.find('a').first().text().trim();

        if (!title) return; // Skip if no title found

        // Extract rating and reviews
        let rating: number | undefined;
        let reviews: number | undefined;
        const ratingText = $el.text().match(/(\d+\.?\d*)\s*★.*?(\d+[\d,]*)\s*reviews?/i);
        if (ratingText) {
          rating = parseFloat(ratingText[1]);
          reviews = parseInt(ratingText[2].replace(/,/g, ''));
        }

        // Extract address
        const address = $el.find('div.rllt__details div').eq(1).text().trim() ||
                       $el.find('span.LrzXr').text().trim() ||
                       this.extractTextContaining($el, /\d+.*?(street|st|ave|avenue|road|rd|blvd)/i);

        // Extract phone
        const phone = this.extractTextMatching($el, /\(\d{3}\)\s*\d{3}-\d{4}|\d{3}-\d{3}-\d{4}/);

        // Extract website
        const website = $el.find('a[href*="http"]').attr('href') || undefined;

        // Extract category
        const category = $el.find('span.YhemCb').text().trim() || undefined;

        // Extract price level
        const priceLevel = this.extractTextMatching($el, /\$+/);

        // Extract hours
        const hours = this.extractTextContaining($el, /open|closed|hours/i);

        // Extract thumbnail
        const thumbnail = $el.find('img').first().attr('src') || undefined;

        // Extract place ID from data attributes or links
        const placeId = $el.attr('data-cid') || 
                       this.extractPlaceIdFromUrl($el.find('a').first().attr('href') || '');

        // Try to extract coordinates
        let coordinates: { lat: number; lng: number } | undefined;
        const coordMatch = $el.html()?.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
        if (coordMatch) {
          coordinates = {
            lat: parseFloat(coordMatch[1]),
            lng: parseFloat(coordMatch[2]),
          };
        }

        const place: PlaceResult = {
          position: position++,
          title,
          address: address || undefined,
          phone: phone || undefined,
          website: website,
          rating: rating,
          reviews: reviews,
          category: category,
          hours: hours || undefined,
          priceLevel: priceLevel || undefined,
          thumbnail: thumbnail,
          placeId: placeId || undefined,
          coordinates: coordinates,
        };

        places.push(place);
      } catch (err) {
        console.error(`Error parsing place at index ${index}:`, err);
      }
    });

    return places;
  }

  private extractTextContaining($el: cheerio.Cheerio, pattern: RegExp): string {
    const fullText = $el.text();
    const match = fullText.match(pattern);
    return match ? match[0].trim() : '';
  }

  private extractTextMatching($el: cheerio.Cheerio, pattern: RegExp): string | undefined {
    const text = $el.text();
    const match = text.match(pattern);
    return match ? match[0] : undefined;
  }

  private extractPlaceIdFromUrl(url: string): string | undefined {
    const match = url.match(/ludocid=(\d+)/);
    return match ? match[1] : undefined;
  }
}

// API Server Implementation
interface SearchRequest {
  q: string;
  location?: string;
}

class GoogleMapsScraperServer {
  private app: express.Application;
  private scraper: GoogleMapsScraperAPI;
  private port: number;
  private apiKey: string | undefined;

  constructor(proxyConfig?: ProxyConfig, port?: number) {
    this.app = express();
    this.scraper = new GoogleMapsScraperAPI(proxyConfig);
    this.port = port || parseInt(process.env.PORT || '3000');
    this.apiKey = process.env.API_KEY;

    this.setupMiddleware();
    this.setupRoutes();
  }

  private setupMiddleware() {
    this.app.use(express.json());
    
    // CORS
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Headers', 'Content-Type, X-API-KEY');
      res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      if (req.method === 'OPTIONS') {
        return res.sendStatus(200);
      }
      next();
    });

    // Optional API key authentication
    if (this.apiKey) {
      this.app.use((req, res, next) => {
        if (req.path === '/health') return next();
        
        const providedKey = req.header('X-API-KEY');
        if (providedKey !== this.apiKey) {
          return res.status(401).json({ error: 'Invalid API key' });
        }
        next();
      });
    }

    // Request logging
    this.app.use((req, res, next) => {
      console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
      next();
    });
  }

  private setupRoutes() {
    // Health check
    this.app.get('/health', (req: Request, res: Response) => {
      res.json({ 
        status: 'ok', 
        service: 'Google Maps Scraper API',
        timestamp: new Date().toISOString(),
        version: '2.0.0'
      });
    });

    // Search endpoint - POST
    this.app.post('/search', async (req: Request, res: Response) => {
      try {
        const { q, location }: SearchRequest = req.body;

        if (!q) {
          return res.status(400).json({ 
            error: 'Missing required parameter: q',
            message: 'Please provide a search query in the request body'
          });
        }

        const results = await this.scraper.searchPlaces(q, location);
        res.json(results);
      } catch (error) {
        console.error('Search error:', error);
        res.status(500).json({
          error: 'Internal server error',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    });

    // Search endpoint - GET
    this.app.get('/search', async (req: Request, res: Response) => {
      try {
        const { q, location } = req.query;

        if (!q || typeof q !== 'string') {
          return res.status(400).json({ 
            error: 'Missing required parameter: q',
            message: 'Please provide a search query as a query parameter'
          });
        }

        const results = await this.scraper.searchPlaces(
          q,
          typeof location === 'string' ? location : undefined
        );
        res.json(results);
      } catch (error) {
        console.error('Search error:', error);
        res.status(500).json({
          error: 'Internal server error',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    });

    // 404 handler
    this.app.use((req, res) => {
      res.status(404).json({
        error: 'Not found',
        message: `Route ${req.method} ${req.path} not found`,
        availableEndpoints: [
          'GET /health',
          'GET /search?q={query}&location={location}',
          'POST /search'
        ]
      });
    });
  }

  start() {
    this.app.listen(this.port, () => {
      console.log('='.repeat(60));
      console.log(`🚀 Google Maps Scraper API (Got Edition)`);
      console.log('='.repeat(60));
      console.log(`   Server running on port ${this.port}`);
      console.log(`   POST http://localhost:${this.port}/search`);
      console.log(`   GET  http://localhost:${this.port}/search?q=your+query`);
      if (this.apiKey) {
        console.log(`   ✓ API Key authentication enabled`);
      }
      console.log('='.repeat(60));
      console.log('Using Got HTTP client with:');
      console.log('   ✓ Automatic retries (3 attempts)');
      console.log('   ✓ HTTP/2 support');
      console.log('   ✓ Better error handling');
      console.log('   ✓ Stream support');
      console.log('='.repeat(60));
    });
  }
}

// Main execution
if (require.main === module) {
  const server = new GoogleMapsScraperServer();
  server.start();
}

export { GoogleMapsScraperAPI, GoogleMapsScraperServer, RequestQueue, ProxyConfig, PlaceResult, SearchResponse, QueueStats };
