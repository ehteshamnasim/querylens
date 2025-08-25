const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

class Storage extends EventEmitter {
  constructor(config) {
    super();
    
    this.config = config;
    this.queries = [];
    this.traces = []; // Add traces storage
    this.sessionId = Date.now();
    this.maxQueries = config.get('maxQueries');
    this.maxTraces = 100; // Keep last 100 traces
    
    this.filePath = path.join(process.cwd(), '.querylens', 'current.json');
    this.tracesPath = path.join(process.cwd(), '.querylens', 'traces.json');
    this.metaPath = path.join(process.cwd(), '.querylens', 'meta.json');
    this.isRunning = false;
  }

  /**
   * Start storage system
   */
  start() {
    this._initializeFiles();
    this._startPeriodicWrite();
    this.isRunning = true;
  }

  /**
   * Add query to storage with circular buffer
   */
  addQuery(query) {
    if (!this.isRunning) return;

    // Circular buffer - remove oldest when full
    if (this.queries.length >= this.maxQueries) {
      this.queries.shift();
    }

    this.queries.push(query);
    
    // Emit event immediately for real-time updates
    this.emit('newQuery', query);
  }

  /**
   * Add trace to storage
   */
  addTrace(trace) {
    if (!this.isRunning) return;

    // Circular buffer for traces
    if (this.traces.length >= this.maxTraces) {
      this.traces.shift();
    }

    this.traces.push(trace);
    
    // Emit event for real-time updates
    this.emit('newTrace', trace);
  }

  /**
   * Clear all queries from memory and file
   */
  clearQueries() {
    this.queries = [];
    this._writeToFile();
    console.log('🗑️  All queries cleared');
  }

  /**
   * Clear all traces
   */
  clearTraces() {
    this.traces = [];
    this._writeTracesToFile();
    console.log('🗑️  All traces cleared');
  }

  /**
   * Get current queries file path
   */
  getCurrentFile() {
    return this.filePath;
  }

  /**
   * Get recent queries
   */
  getRecentQueries(limit = 100) {
    return this.queries.slice(-limit);
  }

  /**
   * Get recent traces
   */
  getRecentTraces(limit = 50) {
    return this.traces.slice(-limit);
  }

  /**
   * Get all queries
   */
  getAllQueries() {
    return [...this.queries];
  }

  /**
   * Get all traces
   */
  getAllTraces() {
    return [...this.traces];
  }

  /**
   * Get total query count
   */
  getTotalQueries() {
    return this.queries.length;
  }

  /**
   * Get total trace count
   */
  getTotalTraces() {
    return this.traces.length;
  }

  /**
   * Stop storage and cleanup
   */
  stop() {
    this.isRunning = false;
    this._writeToFile(); // Final write
    this._writeTracesToFile();
    
    // Clear intervals
    if (this.writeInterval) {
      clearInterval(this.writeInterval);
    }
  }

  /**
   * Initialize storage files
   */
  _initializeFiles() {
    try {
      // Initialize current.json
      if (!fs.existsSync(this.filePath)) {
        fs.writeFileSync(this.filePath, JSON.stringify([], null, 2));
      }

      // Initialize traces.json
      if (!fs.existsSync(this.tracesPath)) {
        fs.writeFileSync(this.tracesPath, JSON.stringify([], null, 2));
      }

      // Initialize meta.json
      const meta = {
        sessionId: this.sessionId,
        startTime: Date.now(),
        version: '1.0.0'
      };
      fs.writeFileSync(this.metaPath, JSON.stringify(meta, null, 2));
    } catch (error) {
      console.error('QueryLens: Error initializing files:', error.message);
    }
  }

  /**
   * Write queries to file (last 500 for performance)
   */
  _writeToFile() {
    if (!this.config.get('enableFileLog')) return;

    try {
      const recentQueries = this.queries.slice(-500);
      fs.writeFileSync(this.filePath, JSON.stringify(recentQueries, null, 2));
      this._updateMeta();
    } catch (error) {
      console.error('QueryLens: Error writing to file:', error.message);
    }
  }

  /**
   * Write traces to file
   */
  _writeTracesToFile() {
    if (!this.config.get('enableFileLog')) return;

    try {
      const recentTraces = this.traces.slice(-50); // Keep last 50 traces in file
      fs.writeFileSync(this.tracesPath, JSON.stringify(recentTraces, null, 2));
    } catch (error) {
      console.error('QueryLens: Error writing traces to file:', error.message);
    }
  }

  /**
   * Update metadata
   */
  _updateMeta() {
    try {
      const meta = {
        sessionId: this.sessionId,
        startTime: Date.now(),
        totalQueries: this.queries.length,
        totalTraces: this.traces.length,
        lastUpdate: Date.now(),
        version: '1.0.0'
      };
      fs.writeFileSync(this.metaPath, JSON.stringify(meta, null, 2));
    } catch (error) {
      // Silent fail for meta update
    }
  }

  /**
   * Start periodic write to file
   */
  _startPeriodicWrite() {
    this.writeInterval = setInterval(() => {
      if (this.isRunning) {
        this._writeToFile();
        this._writeTracesToFile();
      }
    }, 5000); // Write every 5 seconds
  }
}

module.exports = Storage;