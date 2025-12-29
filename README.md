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

## Rate Limiting

**Important**: This scraper includes automatic rate limiting to avoid getting blocked by Google.

- Default delay: 3 seconds between requests + random jitter
- Configurable via `MIN_DELAY_BETWEEN_REQUESTS` in `.env`
- See [IMPROVEMENTS.md](IMPROVEMENTS.md) for detailed configuration guide

**If you get rate limited (429 errors)**:
1. Increase `MIN_DELAY_BETWEEN_REQUESTS` to 5000-10000ms
2. Wait 2-5 minutes before retrying
3. Consider using residential proxies

## Disclaimer

This tool is for educational purposes only. Make sure to comply with Google's Terms of Service and use appropriate rate limiting when scraping.
