# Google Maps Scraper API

A Serper.dev-like API for scraping Google Maps places data using Got HTTP client with proxy support.

## Features

- 🚀 Fast HTTP client powered by Got
- 🔒 Proxy support for bypassing rate limits
- 🎯 Extracts place details: name, address, rating, reviews, website, phone, coordinates
- 🌐 RESTful API server with Express
- 📊 Structured JSON responses
- ⏱️ **Smart rate limiting** with automatic delays
- 🔄 **User-agent rotation** for better reliability
- ♻️ Automatic retries with exponential backoff
- 🛡️ CORS enabled
- 📝 **Detailed error messages** with helpful suggestions
- ⚡ **Parallel processing** - Run multiple searches concurrently with IP rotation
- 🔀 **True IP rotation** - Fresh proxy connection per request
- 🏭 **Queue & Worker System** - Professional async queue with configurable worker pool
- 🔄 **Automatic retries** - Failed requests automatically re-queued (max 2 retries)
- 📊 **Worker statistics** - Track performance per worker with detailed metrics

## Installation

```bash
npm install
```

## Configuration

1. Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

2. Edit `.env` with your proxy credentials:
```env
PROXY_HOST=your_proxy_host
PROXY_PORT=823
PROXY_USERNAME=your_proxy_username
PROXY_PASSWORD=your_proxy_password
PORT=3000
REQUEST_TIMEOUT=30000
```

## Usage

### Run the API Server

```bash
npm start
```

The server will start on `http://localhost:3000`

### Run Tests

```bash
npm test
```

This will run 6 queries in parallel (3 at a time) to demonstrate the batch processing feature.

### Programmatic Usage

**Single search:**
```typescript
import { GoogleMapsScraperAPI } from './google-maps-scraper-got';

const scraper = new GoogleMapsScraperAPI(proxyConfig);
const result = await scraper.searchPlaces('restaurants', 'New York');
console.log(result.places);
```

**Batch search with parallel processing:**
```typescript
const queries = [
  { query: 'restaurants', location: 'New York' },
  { query: 'cafes', location: 'London' },
  { query: 'hotels', location: 'Paris' },
];

// Run 3 requests in parallel at a time
const results = await scraper.batchSearchPlaces(queries, 3);
console.log(`Success rate: ${results.length}/${queries.length}`);
```

**Queue & Worker system (recommended for large batches):**
```typescript
import { RequestQueue } from './google-maps-scraper-got';

// Create queue with 3 workers
const queue = new RequestQueue(scraper, 3);

// Add tasks to queue
queue.addToQueue('restaurants', 'New York');
queue.addToQueue('cafes', 'London');
queue.addToQueue('hotels', 'Paris');

// Process with automatic retries and worker management
const results = await queue.processQueue();
console.log(`Completed: ${results.size} requests`);
```

### Development Mode

```bash
npm run dev
```

## API Endpoints

### Search Places

**GET** `/search?q={query}&location={location}`

**POST** `/search`
```json
{
  "q": "restaurants",
  "location": "New York"
}
```

**Response:**
```json
{
  "searchParameters": {
    "q": "restaurants New York",
    "type": "places",
    "location": "New York"
  },
  "places": [
    {
      "position": 1,
      "title": "Restaurant Name",
      "address": "123 Main St",
      "rating": 4.5,
      "reviews": 1000,
      "category": "Italian",
      "phone": "(212) 555-0123",
      "website": "https://example.com",
      "priceLevel": "$$",
      "coordinates": {
        "lat": 40.7128,
        "lng": -74.0060
      }
    }
  ],
  "credits": 1
}
```

### Health Check

**GET** `/health`

## Project Structure

```
.
├── google-maps-scraper-got.ts  # Main scraper and API server
├── test-scraper-got.ts         # Test script
├── .env                        # Environment variables (not in git)
├── .env.example                # Environment variables template
├── package.json                # Dependencies and scripts
├── tsconfig.json               # TypeScript configuration
└── README.md                   # This file
```

## Technologies

- **TypeScript** - Type-safe JavaScript
- **Got** - HTTP client with HTTP/2 support
- **Cheerio** - HTML parsing
- **Express** - Web server
- **hpagent** - HTTP/HTTPS proxy agent
- **dotenv** - Environment variable management

## License

MIT

## Contributing

Pull requests are welcome! For major changes, please open an issue first to discuss what you would like to change.

## Rate Limiting & Anti-Bot Features

**Important**: This scraper includes advanced anti-detection features:

- **Exponential Backoff**: Delays increase automatically after every 3 requests (1x → 1.5x → 2x → 2.5x → 3x max)
- **Cookie Management**: Maintains session cookies like a real browser
- **User-Agent Rotation**: Randomly selects from 5 different browser user agents
- **Referer Headers**: Adds proper referer headers after the first request
- **Random Jitter**: Adds 1-4 seconds of random delay to make timing unpredictable
- Default base delay: 8 seconds (increases with exponential backoff)
- Configurable via `MIN_DELAY_BETWEEN_REQUESTS` in `.env`

**If you get rate limited (429 errors)**:
1. Increase `MIN_DELAY_BETWEEN_REQUESTS` to 12000-15000ms (12-15 seconds)
2. Wait 5-10 minutes before retrying to let Google's rate limit reset
3. Consider using residential proxies instead of datacenter proxies
4. Limit batch sizes to 3-5 requests per session

## Why Can't This Match Serper.dev's Reliability?

**Important Understanding**: Even with rotating residential proxies, you're still getting blocked. Here's why:

### The Real Problem

1. **Proxy Pool Contamination**: Your rotating proxy service (DataImpulse) assigns IPs from a pool. Many of these IPs are **already flagged by Google** from other users' scraping activity
2. **Limited IP Pool**: Rotating proxies don't guarantee "clean" IPs - you might get an IP that was just used by someone else to scrape Google
3. **Detection Beyond IP**: Google detects bots through multiple signals:
   - TLS fingerprinting (HTTP client signatures)
   - Request timing patterns
   - Missing browser-specific headers
   - Lack of JavaScript execution
   - HTTP/2 connection behavior

### Why Serper.dev Works Smoothly

1. **Official API Access**: They likely have agreements with Google or use Google's official Places API
2. **Massive Clean IP Pool**: Enterprise-level infrastructure with hundreds of residential IPs that aren't flagged
3. **Browser Automation**: Headless browsers (Puppeteer/Playwright) with full JavaScript execution
4. **Distributed Architecture**: Requests spread across many servers and IPs simultaneously
5. **Request Fingerprinting**: Perfect browser fingerprints that match real users

### What This Scraper Does

✅ **Implemented**:
- **Parallel processing** (3 concurrent requests with different IPs)
- **IP rotation** (new proxy connection per request)
- **User-agent rotation** (5 different browsers)
- **Cookie management** (session persistence)
- **Exponential backoff** (delays increase over time)
- **Referer headers** (mimics real browsing)
- **Batch processing** (handles multiple queries efficiently)

❌ **Still Detectable**:
- Direct HTTP requests (not real browser)
- No JavaScript execution
- HTTP/1.1 client fingerprint
- Predictable timing even with jitter
- No browser-level TLS fingerprinting

### Test Results

With parallel processing (3 concurrent requests):
- **Success rate: 66.7%** (4 out of 6 requests)
- **Improvement**: 2x better than sequential requests
- Each parallel request gets a different IP from the rotating pool
- Some IPs may still be pre-flagged by Google

### Recommendations for Production Use

**Option 1: Use Official APIs** (Best)
- Serper.dev API ($5/1000 requests)
- Google Places API (official)
- SerpAPI, ScraperAPI, etc.

**Option 2: Advanced Scraping** (Complex)
- Puppeteer/Playwright with stealth plugins
- Residential proxy rotation (clean IPs only)
- Distributed scraping across multiple servers
- CAPTCHA solving service integration

**Option 3: Accept Limitations** (Current approach)
- Use this scraper for small-scale testing
- Expect 30-50% success rate even with rotating proxies
- Keep delays at 10-15 seconds minimum
- Run 3-5 requests max per session
- Wait 10+ minutes between batches

## Disclaimer

This tool is for educational purposes only. Make sure to comply with Google's Terms of Service and use appropriate rate limiting when scraping. For production use, consider using official APIs like Serper.dev instead.
