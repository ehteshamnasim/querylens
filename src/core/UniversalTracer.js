const { AsyncLocalStorage } = require('async_hooks');

class UniversalTracer {
  constructor(queryLens) {
    this.queryLens = queryLens;
    this.asyncStorage = new AsyncLocalStorage();
    this.activeTraces = new Map();
  }

  /**
   * Universal HTTP middleware for Express, Fastify, etc.
   */
  middleware() {
    const tracer = this;
    
    return (req, res, next) => {
      const traceId = this.generateTraceId();
      const startTime = Date.now();

      // Extract URL safely
      const url = req.url || req.originalUrl || req.raw?.url || '/';
      const method = req.method || 'GET';

      const trace = {
        traceId,
        startTime,
        request: {
          method: method,
          url: url,
          headers: req.headers || {},
          body: req.body,
          params: req.params,
          query: req.query || req.raw?.query
        },
        spans: [],
        queries: [],
        currentSpan: null
      };

      this.activeTraces.set(traceId, trace);

      // Store in async context
      this.asyncStorage.run({ traceId, trace }, () => {
        // Add main request span
        const requestSpan = this.addSpan(`${method} ${url}`, 'http', {
          method: method,
          url: url
        });

        // Hook into response
        this.hookResponse(res, tracer, traceId, requestSpan, startTime);

        if (next) next();
      });
    };
  }

  /**
   * Hook into response to capture completion
   */
  hookResponse(res, tracer, traceId, requestSpan, startTime) {
    let responseHooked = false;
    
    const completeTrace = (result = null) => {
      if (responseHooked) return;
      responseHooked = true;
      
      const endTime = Date.now();
      const totalDuration = endTime - startTime;

      // Complete the request span
      tracer.endSpan(requestSpan, result);

      // Complete trace
      const completedTrace = tracer.completeTrace(traceId, {
        statusCode: res.statusCode,
        headers: res.getHeaders ? res.getHeaders() : {},
        duration: totalDuration
      });

      if (completedTrace) {
        tracer.queryLens.logTrace(completedTrace);
      }
    };

    // Hook end method
    const originalEnd = res.end;
    res.end = function(chunk, encoding) {
      completeTrace();
      originalEnd.call(this, chunk, encoding);
    };

    // Hook json method if exists
    if (res.json) {
      const originalJson = res.json;
      res.json = function(obj) {
        completeTrace(obj);
        originalJson.call(this, obj);
      };
    }

    // Hook send method if exists
    if (res.send) {
      const originalSend = res.send;
      res.send = function(data) {
        completeTrace(data);
        originalSend.call(this, data);
      };
    }

    // Fallback: hook on finish event
    res.on('finish', () => {
      completeTrace();
    });

    // Error handling
    res.on('error', (error) => {
      tracer.endSpan(requestSpan, null, error);
      completeTrace();
    });
  }

  /**
   * Add span to current trace
   */
  addSpan(name, type, metadata = {}) {
    const context = this.asyncStorage.getStore();
    if (!context) return null;

    const span = {
      id: this.generateSpanId(),
      name,
      type,
      startTime: Date.now(),
      metadata,
      parentId: context.trace.currentSpan?.id || null
    };

    context.trace.spans.push(span);
    context.trace.currentSpan = span;

    return span;
  }

  /**
   * End span
   */
  endSpan(span, result = null, error = null) {
    if (!span) return;

    span.endTime = Date.now();
    span.duration = span.endTime - span.startTime;
    span.success = !error;
    
    if (result && typeof result === 'object') {
      span.result = { 
        type: typeof result, 
        keys: Array.isArray(result) ? `Array(${result.length})` : Object.keys(result).slice(0, 5) 
      };
    }
    if (error) span.error = error.message;

    const context = this.asyncStorage.getStore();
    if (context) {
      const parentSpan = context.trace.spans.find(s => s.id === span.parentId);
      context.trace.currentSpan = parentSpan || null;
    }
  }

  /**
   * Add query to current trace
   */
  addQuery(queryData) {
    const context = this.asyncStorage.getStore();
    if (!context) return queryData;

    const enhancedQuery = {
      ...queryData,
      traceId: context.traceId,
      spanId: context.trace.currentSpan?.id || null,
      spanName: context.trace.currentSpan?.name || 'unknown'
    };

    context.trace.queries.push(enhancedQuery);
    return enhancedQuery;
  }

  /**
   * Get current trace context
   */
  getCurrentTrace() {
    const context = this.asyncStorage.getStore();
    return context?.trace || null;
  }

  /**
   * Manual span creation (for decorators)
   */
  withSpan(name, type, fn) {
    const span = this.addSpan(name, type);
    
    try {
      const result = fn();
      
      if (result && typeof result.then === 'function') {
        return result
          .then(res => {
            this.endSpan(span, res);
            return res;
          })
          .catch(err => {
            this.endSpan(span, null, err);
            throw err;
          });
      } else {
        this.endSpan(span, result);
        return result;
      }
    } catch (error) {
      this.endSpan(span, null, error);
      throw error;
    }
  }

  /**
   * Complete trace
   */
  completeTrace(traceId, responseInfo = {}) {
    const trace = this.activeTraces.get(traceId);
    if (!trace) return null;

    trace.endTime = Date.now();
    trace.totalDuration = trace.endTime - trace.startTime;
    trace.response = responseInfo;
    trace.flow = this.buildExecutionFlow(trace);

    this.activeTraces.delete(traceId);
    return trace;
  }

  /**
   * Build execution flow
   */
  buildExecutionFlow(trace) {
    const flow = [];
    const spans = [...trace.spans].sort((a, b) => a.startTime - b.startTime);

    for (const span of spans) {
      const spanQueries = trace.queries.filter(q => q.spanId === span.id);
      
      flow.push({
        type: 'span',
        name: span.name,
        spanType: span.type,
        duration: span.duration || 0,
        success: span.success,
        metadata: span.metadata,
        queries: spanQueries.length,
        error: span.error
      });

      // Add queries for this span
      spanQueries.forEach(query => {
        flow.push({
          type: 'query',
          sql: query.sql ? query.sql.substring(0, 100) + (query.sql.length > 100 ? '...' : '') : '',
          duration: query.duration || 0,
          success: query.success,
          rowCount: query.rowCount || 0,
          parentSpan: span.name
        });
      });
    }

    return flow;
  }

  generateTraceId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
  }

  generateSpanId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }
}

module.exports = UniversalTracer;