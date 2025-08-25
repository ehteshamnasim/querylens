const fs = require('fs');
const path = require('path');
const { EventEmitter } = require('events');

const Storage = require('./Storage');
const Analyzer = require('./Analyzer');
const Timer = require('./Timer');
const Config = require('./Config');
const HttpServer = require('../server/HttpServer');
const FileWatcher = require('../server/FileWatcher');
const UniversalTracer = require('./UniversalTracer');
const setupLibraryTracing = require('../adapters/LibraryTracer');

class QueryLens extends EventEmitter {
  constructor(options = {}) {
    super();
    
    this.config = new Config(options);
    this.storage = new Storage(this.config);
    this.analyzer = new Analyzer(this.config);
    this.timer = new Timer();
    this.adapters = [];
    this.isRunning = false;
    this.httpServer = null;
    this.fileWatcher = null;

    // Initialize tracing
    this.tracer = new UniversalTracer(this);
    this.autoSetup = options.autoSetup !== false;

    this._setupDirectories();
    this._initializeAdapters();
  }

  /**
   * Start QueryLens monitoring
   */
  async start() {
    if (this.isRunning) return;

    console.log('🔍 Starting QueryLens...');
    
    try {
      // Start storage system
      this.storage.start();
      
      // Start HTTP server for UI
      this.httpServer = new HttpServer(this.config, this.storage);
      await this.httpServer.start();
      
      // Start file watcher
      this.fileWatcher = new FileWatcher(this.storage.getCurrentFile());
      this.fileWatcher.start();
      
      // Initialize adapters (if any exist)
      for (const adapter of this.adapters) {
        if (adapter && typeof adapter.start === 'function') {
          adapter.start();
        }
      }

      // Auto-setup databases if enabled
      if (this.autoSetup) {
        this._autoSetupDatabases();
      }

      // Setup library tracing if enabled
      if (this.config.get('enableTracing')) {
        setupLibraryTracing(this);
      }

      this.isRunning = true;
      
      console.log('✅ QueryLens started successfully!');
      console.log('\n' + '='.repeat(60));
      console.log('🌐 QueryLens Dashboard: \x1b]8;;http://localhost:' + this.config.get('port') + '\x1b\\http://localhost:' + this.config.get('port') + '\x1b]8;;\x1b\\');
      console.log('='.repeat(60) + '\n');
      console.log('📊 Database queries are now being monitored');
      if (this.config.get('enableTracing')) {
        console.log('🔍 Request tracing is enabled');
      }
      
    } catch (error) {
      console.error('❌ Failed to start QueryLens:', error.message);
      this.stop();
    }
  }

  /**
   * Stop QueryLens and cleanup
   */
  stop() {
    if (!this.isRunning) return;

    console.log('🛑 Stopping QueryLens...');

    // Stop all components
    for (const adapter of this.adapters) {
      if (adapter && typeof adapter.stop === 'function') {
        adapter.stop();
      }
    }

    if (this.storage) this.storage.stop();
    if (this.fileWatcher) this.fileWatcher.stop();
    if (this.httpServer) this.httpServer.stop();

    this.isRunning = false;
    console.log('✅ QueryLens stopped');
  }

  /**
   * Get tracing middleware
   */
  getMiddleware() {
    return this.tracer.middleware();
  }

  /**
   * Log a database query
   */
  logQuery(queryData) {
    try {
      const enrichedQuery = {
        ...queryData,
        id: this._generateId(),
        timestamp: Date.now(),
        duration: queryData.duration || this.timer.measure(queryData.startTime),
        sessionId: this.storage.sessionId
      };

      // Add tracing information if available
      if (this.tracer) {
        const enhancedWithTrace = this.tracer.addQuery(enrichedQuery);
        enrichedQuery.traceId = enhancedWithTrace.traceId;
        enrichedQuery.spanId = enhancedWithTrace.spanId;
        enrichedQuery.spanName = enhancedWithTrace.spanName;
      }

      // Run analysis
      const analysis = this.analyzer.analyzeQuery(enrichedQuery);
      enrichedQuery.analysis = analysis;

      // Store query
      this.storage.addQuery(enrichedQuery);

      // Emit event for real-time updates
      this.emit('query', enrichedQuery);

      // Log warnings
      if (analysis.warnings.length > 0) {
        console.warn(`⚠️  Query warnings:`, analysis.warnings);
      }

      // Log slow queries
      if (analysis.isSlowQuery) {
        console.warn(`🐌 Slow Query (${enrichedQuery.duration}ms):`, 
          enrichedQuery.sql.substring(0, 100) + '...');
      }

    } catch (error) {
      console.error('QueryLens: Error logging query:', error.message);
    }
  }

  /**
   * Log a complete request trace
   */
  logTrace(traceData) {
    try {
      const enhancedTrace = {
        ...traceData,
        id: this._generateId(),
        timestamp: Date.now(),
        sessionId: this.storage.sessionId
      };

      // Store trace
      this.storage.addTrace(enhancedTrace);

      // Emit event for real-time updates
      this.emit('trace', enhancedTrace);

      console.log(`📊 ${traceData.request.method} ${traceData.request.url} - ${traceData.totalDuration}ms (${traceData.queries.length} queries, ${traceData.spans.length} spans)`);

    } catch (error) {
      console.error('QueryLens: Error logging trace:', error.message);
    }
  }

  /**
   * Get query statistics
   */
  getStats() {
    return {
      totalQueries: this.storage.getTotalQueries(),
      totalTraces: this.storage.getTotalTraces(),
      recentQueries: this.storage.getRecentQueries(10),
      recentTraces: this.storage.getRecentTraces(5),
      sessionId: this.storage.sessionId,
      isRunning: this.isRunning
    };
  }

  /**
 * Get combined data for UI
 */
getCombinedData() {
  const queries = this.storage.getRecentQueries(100);
  const traces = this.storage.getRecentTraces(50);
  
  // Combine and sort by timestamp
  const combined = [];
  
  // Add standalone queries (not part of traces)
  queries.forEach(query => {
    if (!query.traceId) {
      combined.push({
        type: 'query',
        id: query.id,
        timestamp: query.timestamp,
        data: query
      });
    }
  });
  
  // Add traces with their queries
  traces.forEach(trace => {
    combined.push({
      type: 'trace',
      id: trace.id,
      timestamp: trace.timestamp,
      data: trace
    });
  });
  
  // Sort by timestamp (newest first)
  return combined.sort((a, b) => b.timestamp - a.timestamp);
}

  /**
   * Setup required directories
   */
  _setupDirectories() {
    const dir = path.join(process.cwd(), '.querylens');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  /**
   * Initialize legacy adapters (if they exist)
   */
  _initializeAdapters() {
    this.adapters = [];
  }

  /**
   * Auto-setup databases (Hybrid approach)
   */
  _autoSetupDatabases() {
    console.log('🔄 Auto-detecting databases...');
    
    // Auto-setup TypeORM
    setTimeout(() => {
      try {
        const setupTypeORM = require('../adapters/TypeORMSetup');
        setupTypeORM();
        console.log('🔧 Auto-setup: TypeORM configured');
      } catch (error) {
        // Silent for TypeORM errors in auto-setup
      }
    }, 1000);

    console.log('💡 Auto-setup complete. For manual control, use initQueryLens({ autoSetup: false })');
  }

  /**
   * Generate unique ID
   */
  _generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }
}

module.exports = QueryLens;