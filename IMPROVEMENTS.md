# Scraper Improvements - Rate Limiting & Robustness

## Changes Made

### 1. **Automatic Rate Limiting**
- ✅ Added automatic delays between requests (configurable via `.env`)
- ✅ Random jitter (0-2 seconds) to make requests less predictable
- ✅ Prevents consecutive rapid requests that trigger Google's rate limits

### 2. **Better User-Agent Rotation**
- ✅ Rotates between 5 different realistic user agents
- ✅ Includes Chrome, Firefox, and Safari on Windows/Mac
- ✅ Added realistic browser headers (Sec-Fetch-*, Cache-Control)

### 3. **Improved Error Handling**
- ✅ Detects CAPTCHA/rate limit pages before parsing
- ✅ Specific error messages for 429 (Too Many Requests)
- ✅ Helpful suggestions when rate limited
- ✅ Removed 429 from auto-retry list (waits instead)

### 4. **Smarter Retry Logic**
- ✅ Reduced retry attempts from 3 to 2
- ✅ 5-second delay before each retry
- ✅ Better retry logging with warnings

### 5. **Configuration Options**
- ✅ `MIN_DELAY_BETWEEN_REQUESTS` in `.env` (default: 3000ms)
- ✅ Easy to adjust based on your needs

## Environment Variables

Add to your `.env` file:

```env
# Rate Limiting Configuration
MIN_DELAY_BETWEEN_REQUESTS=3000
# Increase to 5000-10000 if you still get rate limited
```

## Usage Tips

### If You Get Rate Limited:

1. **Increase the delay:**
   ```env
   MIN_DELAY_BETWEEN_REQUESTS=5000  # 5 seconds
   ```

2. **Wait 2-5 minutes** before trying again

3. **Reduce the number of concurrent requests**

4. **Use a different proxy IP** (contact your proxy provider)

### Recommended Settings:

| Use Case | MIN_DELAY_BETWEEN_REQUESTS | Notes |
|----------|---------------------------|-------|
| Development/Testing | 3000-5000ms | Safe for occasional use |
| Light Production | 5000-8000ms | Good balance |
| Heavy Scraping | 10000-15000ms | Safest, slower |

## How It Works

### Request Flow:

1. **Check last request time**
2. **Wait minimum delay + random jitter** (if needed)
3. **Make request with random user agent**
4. **Check for CAPTCHA/rate limit in response**
5. **Parse results or throw helpful error**

### On Failure:

- **Network error**: Retry after 5s (max 2 retries)
- **429 error**: Don't retry, show helpful message
- **CAPTCHA detected**: Stop immediately, show error

## Testing

The test file now runs only 2 queries by default:
- New York
- Dhaka

To test more locations, uncomment lines in `test-scraper-got.ts`:

```typescript
await testScraper('restaurants', 'Khulna');   // Uncomment to test
await testScraper('restaurants', 'Rajshahi'); // Uncomment to test
```

**⚠️ Warning**: Testing all 6 locations rapidly WILL trigger rate limits!

## Best Practices

1. **Start with higher delays** (5-10 seconds) and reduce if working well
2. **Monitor for 429 errors** and adjust accordingly
3. **Use during off-peak hours** when possible
4. **Rotate proxy IPs** if available from your provider
5. **Don't run multiple instances** simultaneously

## Advanced: Multiple Proxies

If you have multiple proxy IPs, you can rotate them to reduce rate limiting:

```typescript
// Example: Create multiple scraper instances with different proxies
const proxies = [
  { host: 'proxy1.com', port: 823, username: 'user1', password: 'pass1' },
  { host: 'proxy2.com', port: 823, username: 'user2', password: 'pass2' },
];

// Round-robin between proxies
let currentProxy = 0;
const scraper = new GoogleMapsScraperAPI(proxies[currentProxy++ % proxies.length]);
```

## Monitoring

The scraper now provides helpful console output:

- `⏳ Waiting Xs before next request...` - Rate limiting active
- `⚠️ Request failed: ...` - Network error
- `⏳ Waiting 5s before retry X/2...` - Retrying failed request
- `⚠️ Google returned a CAPTCHA/rate limit page` - Rate limited

## Troubleshooting

### Still getting 429 errors?

1. Increase `MIN_DELAY_BETWEEN_REQUESTS` to 10000 or higher
2. Check if your proxy IP is already flagged by Google
3. Try a different proxy service (residential proxies work better)
4. Reduce total number of requests per hour

### Getting CAPTCHA pages?

- Your proxy IP might be flagged
- Try switching to a different proxy
- Wait 30+ minutes before trying again
- Consider using residential proxies instead of datacenter proxies

### Proxy not working?

1. Verify credentials in `.env` file
2. Test proxy separately: `curl -x http://user:pass@host:port https://google.com`
3. Check if proxy supports HTTPS
4. Contact your proxy provider

## Support

If you continue to have issues:
1. Check the `debug-response.html` file
2. Look for error patterns in console output
3. Try the official Google Maps API as an alternative
4. Consider using a managed scraping service
