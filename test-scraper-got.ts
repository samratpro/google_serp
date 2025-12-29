import { GoogleMapsScraperAPI, ProxyConfig } from './google-maps-scraper-got';
import { RequestQueue } from './queue';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Run test with queue and worker system
(async () => {
  console.log('Starting Google Maps Scraper test with Queue & Worker system...\n');

  // Load proxy config
  const proxyConfig: ProxyConfig = {
    host: process.env.PROXY_HOST || 'gw.dataimpulse.com',
    port: parseInt(process.env.PROXY_PORT || '823'),
    username: process.env.PROXY_USERNAME || '',
    password: process.env.PROXY_PASSWORD || '',
  };

  // Create scraper instance
  const scraper = new GoogleMapsScraperAPI(proxyConfig);

  // Create queue with 3 workers
  const queue = new RequestQueue(scraper, 3);

  console.log('📋 Adding tasks to queue...\n');

  // Add queries to queue
  queue.addToQueue('restaurants', 'New York');
  queue.addToQueue('restaurants', 'Dhaka');
  queue.addToQueue('restaurants', 'Khulna');
  queue.addToQueue('restaurants', 'Rajshahi');
  queue.addToQueue('restaurants', 'Barishal');
  queue.addToQueue('restaurants', 'Sylhet');

  // Process queue with workers
  const startTime = Date.now();
  const results = await queue.processQueue();
  const duration = ((Date.now() - startTime) / 1000).toFixed(1);

  // Display detailed results
  console.log('\n📝 DETAILED RESULTS:');
  console.log('='.repeat(60));

  let index = 1;
  for (const [id, result] of results.entries()) {
    console.log(`\n${index}. ${result.searchParameters.q}`);
    console.log(`   ID: ${id}`);
    console.log(`   Places found: ${result.places.length}`);
    if (result.places.length > 0) {
      console.log(`   Top result: ${result.places[0].title}`);
    }
    index++;
  }

  console.log('\n' + '='.repeat(60));
  console.log(`⏱️  Total time: ${duration}s`);
  console.log('✅ Queue processing completed.\n');
  console.log('💡 Tip: Adjust worker count (default: 3) for different performance');
})();