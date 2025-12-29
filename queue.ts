import { GoogleMapsScraperAPI, SearchResponse } from './google-maps-scraper-got';

/**
 * Request queue item
 */
export interface QueueItem {
  id: string;
  query: string;
  location?: string;
  retries: number;
  addedAt: number;
}

/**
 * Worker status
 */
export interface WorkerStatus {
  id: number;
  busy: boolean;
  currentTask?: string;
  completedTasks: number;
  failedTasks: number;
}

/**
 * Queue statistics
 */
export interface QueueStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  workers: WorkerStatus[];
}

/**
 * Request Queue with Worker Pool
 */
export class RequestQueue {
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
