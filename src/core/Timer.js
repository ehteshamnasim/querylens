class Timer {
  constructor() {
    this.startTimes = new Map();
  }

  /**
   * Start timing an operation
   */
  start(id) {
    this.startTimes.set(id, Date.now());
  }

  /**
   * End timing and get duration
   */
  end(id) {
    const startTime = this.startTimes.get(id);
    if (!startTime) return 0;
    
    const duration = Date.now() - startTime;
    this.startTimes.delete(id);
    return duration;
  }

  /**
   * Measure duration from start time
   */
  measure(startTime) {
    return Date.now() - startTime;
  }

  /**
   * Get current timestamp
   */
  now() {
    return Date.now();
  }
}

module.exports = Timer;