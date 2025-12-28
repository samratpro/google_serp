# Setup Instructions

## Quick Start

1. **Clone the repository**
   ```bash
   git clone <your-repo-url>
   cd serp
   ```

2. **Install dependencies**
   ```bash
   npm install
   ```

3. **Configure environment variables**
   ```bash
   cp .env.example .env
   ```

   Then edit `.env` and add your proxy credentials:
   ```env
   PROXY_HOST=your_proxy_host
   PROXY_PORT=823
   PROXY_USERNAME=your_proxy_username
   PROXY_PASSWORD=your_proxy_password
   ```

4. **Run the test**
   ```bash
   npm test
   ```

5. **Start the API server**
   ```bash
   npm start
   ```

   Or in development mode with auto-reload:
   ```bash
   npm run dev
   ```

## Files Overview

- **`.env`** - Your private configuration (NOT in git)
- **`.env.example`** - Template for environment variables (in git)
- **`.gitignore`** - Files to exclude from git
- **`google-maps-scraper-got.ts`** - Main scraper and API server
- **`test-scraper-got.ts`** - Test script
- **`tsconfig.json`** - TypeScript configuration
- **`package.json`** - Dependencies and npm scripts

## Security Notes

⚠️ **Important**: Never commit the `.env` file to git! It contains sensitive credentials.

✅ The `.gitignore` file is configured to exclude:
- `.env` file (your credentials)
- `node_modules/` directory
- `debug-response.html` (scraped HTML)
- Build output files

## Pushing to GitHub

```bash
# Add all files
git add .

# Create initial commit
git commit -m "Initial commit: Google Maps Scraper API"

# Add remote repository
git remote add origin https://github.com/yourusername/your-repo-name.git

# Push to GitHub
git push -u origin master
```

## Troubleshooting

### Proxy Issues
- Verify your proxy credentials in `.env`
- Test proxy connection separately
- Check if proxy supports HTTP/HTTPS

### No Results Found
- Google might be blocking the proxy IP
- Try a different search query
- Check `debug-response.html` to see what Google returned

### TypeScript Errors
- Run `npm install` to ensure all dependencies are installed
- Check that `tsconfig.json` is present

## Environment Variables Reference

| Variable | Description | Default |
|----------|-------------|---------|
| `PROXY_HOST` | Proxy server hostname | - |
| `PROXY_PORT` | Proxy server port | 823 |
| `PROXY_USERNAME` | Proxy authentication username | - |
| `PROXY_PASSWORD` | Proxy authentication password | - |
| `PORT` | API server port | 3000 |
| `REQUEST_TIMEOUT` | Request timeout in ms | 30000 |
| `API_KEY` | Optional API key for authentication | - |
