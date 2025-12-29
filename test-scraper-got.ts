import { GoogleMapsScraperAPI, ProxyConfig } from './google-maps-scraper-got';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Run test with parallel processing
(async () => {
  console.log('Starting Google Maps Scraper test with parallel processing...\n');

  // Load proxy config
  const proxyConfig: ProxyConfig = {
    host: process.env.PROXY_HOST || 'gw.dataimpulse.com',
    port: parseInt(process.env.PROXY_PORT || '823'),
    username: process.env.PROXY_USERNAME || '',
    password: process.env.PROXY_PASSWORD || '',
  };

  const scraper = new GoogleMapsScraperAPI(proxyConfig);

  // Define queries to search
  const queries = [
    { query: 'restaurants', location: 'New York' },
    { query: 'restaurants', location: 'Dhaka' },
    { query: 'restaurants', location: 'Khulna' },
    { query: 'restaurants', location: 'Rajshahi' },
    { query: 'restaurants', location: 'Barishal' },
    { query: 'restaurants', location: 'Sylhet' },
  ];

  // Run batch search with 3 parallel requests at a time
  const results = await scraper.batchSearchPlaces(queries, 3);

  // Display summary
  console.log('='.repeat(60));
  console.log('📊 RESULTS SUMMARY');
  console.log('='.repeat(60));
  console.log(`Total queries: ${queries.length}`);
  console.log(`Successful: ${results.length}`);
  console.log(`Failed: ${queries.length - results.length}`);
  console.log(`Success rate: ${((results.length / queries.length) * 100).toFixed(1)}%`);

  results.forEach((result, index) => {
    console.log(`\n${index + 1}. ${result.searchParameters.q}`);
    console.log(`   Places found: ${result.places.length}`);
    if (result.places.length > 0) {
      console.log(`   Top result: ${result.places[0].title}`);
    }
  });

  console.log('\n' + '='.repeat(60));
  console.log('✅ Google Maps Scraper test completed.\n');
  console.log('💡 Tip: Adjust concurrency in .env or code for better results');
})();