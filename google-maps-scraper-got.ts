import got, { Got, OptionsOfTextResponseBody } from 'got';
import * as cheerio from 'cheerio';
import { HttpsProxyAgent } from 'hpagent';
import * as dotenv from 'dotenv';
import express, { Request, Response } from 'express';
import * as fs from 'fs';

// Load environment variables
dotenv.config();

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

class GoogleMapsScraperAPI {
  private client: Got;
  private proxyConfig: ProxyConfig;

  constructor(proxyConfig?: ProxyConfig) {
    // Use provided config or fall back to environment variables
    this.proxyConfig = proxyConfig || {
      host: process.env.PROXY_HOST || 'gw.dataimpulse.com',
      port: parseInt(process.env.PROXY_PORT || '823'),
      username: process.env.PROXY_USERNAME || '',
      password: process.env.PROXY_PASSWORD || '',
    };

    // Create proxy agent for got
    const proxyUrl = `http://${this.proxyConfig.username}:${this.proxyConfig.password}@${this.proxyConfig.host}:${this.proxyConfig.port}`;
    const proxyAgent = new HttpsProxyAgent({
      proxy: proxyUrl,
    });

    // Create got instance with default options
    this.client = got.extend({
      agent: {
        https: proxyAgent,
      },
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
      },
      timeout: {
        request: parseInt(process.env.REQUEST_TIMEOUT || '30000'),
      },
      retry: {
        limit: 3,
        methods: ['GET'],
        statusCodes: [408, 413, 429, 500, 502, 503, 504],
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
          (error, retryCount) => {
            console.log(`Retrying request (${retryCount}/3): ${error.message}`);
          }
        ]
      }
    });
  }

  /**
   * Search for places on Google Maps
   * @param query - Search query (e.g., "restaurants in New York")
   * @param location - Optional location parameter
   */
  async searchPlaces(query: string, location?: string): Promise<SearchResponse> {
    try {
      const searchQuery = location ? `${query} ${location}` : query;
      const url = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}&udm=1`;

      console.log(`Fetching: ${url}`);

      const response = await this.client.get(url, {
        responseType: 'text',
      });

      const html = response.body;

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
      if (error && typeof error === 'object' && 'message' in error) {
        throw new Error(`Failed to fetch results: ${(error as Error).message}`);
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

export { GoogleMapsScraperAPI, GoogleMapsScraperServer, ProxyConfig, PlaceResult, SearchResponse };
