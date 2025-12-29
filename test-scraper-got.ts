import { GoogleMapsScraperAPI, ProxyConfig } from './google-maps-scraper-got';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

const testScraper = async (query: string, location: string): Promise<void> => {
  // Load proxy config from environment variables
  const proxyConfig: ProxyConfig = {
    host: process.env.PROXY_HOST || 'gw.dataimpulse.com',
    port: parseInt(process.env.PROXY_PORT || '823'),
    username: process.env.PROXY_USERNAME || '',
    password: process.env.PROXY_PASSWORD || '',
  };

  const scraper = new GoogleMapsScraperAPI(proxyConfig);

  console.log('🔍 Testing Google Maps Scraper (Got Edition)\n');
  console.log('='.repeat(60));

  try {
    console.log(`\n📍 Searching for "${query}" in "${location}"...\n`);
    const results = await scraper.searchPlaces(query, location);
    
    console.log(`✅ Found ${results.places.length} places`);
    
    if (results.places.length === 0) {
      console.log('\n⚠️  No results found. Try a different query or location.');
      return;
    }

    console.log('\nTop 3 results:');
    results.places.slice(0, 3).forEach((place, index) => {
      console.log(`\n${index + 1}. ${place.title}`);
      console.log(`   📍 Address: ${place.address || 'N/A'}`);
      console.log(`   ⭐ Rating: ${place.rating || 'N/A'} (${place.reviews || 0} reviews)`);
      console.log(`   🏷️  Category: ${place.category || 'N/A'}`);
      console.log(`   📞 Phone: ${place.phone || 'N/A'}`);
      console.log(`   🌐 Website: ${place.website || 'N/A'}`);
      if (place.coordinates) {
        console.log(`   🗺️  Coordinates: ${place.coordinates.lat}, ${place.coordinates.lng}`);
      }
    });

    console.log('\n' + '='.repeat(60));
    console.log('\n📊 Full API Response:\n');
    console.log(JSON.stringify(results, null, 2));
    console.log('\n' + '='.repeat(60));
    console.log('✅ Test completed successfully!');
    console.log('='.repeat(60) + '\n');

  } catch (error) {
    console.error('\n❌ Error during testing:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Stack trace:', error.stack);
    }
  }
};

// Run test
(async () => {
  console.log('Starting Google Maps Scraper test...\n');

  // Test with fewer queries to avoid rate limiting
  // Uncomment more queries as needed, but be aware of rate limits
  await testScraper('restaurants', 'New York');
  await testScraper('restaurants', 'Dhaka');
  await testScraper('restaurants', 'Khulna');
  // await testScraper('restaurants', 'Rajshahi');
  // await testScraper('restaurants', 'Barishal');
  // await testScraper('restaurants', 'Sylhet');

  console.log('\n✅ Google Maps Scraper test completed.\n');
  console.log('💡 Tip: If you got rate limited, increase MIN_DELAY_BETWEEN_REQUESTS in .env');
})();