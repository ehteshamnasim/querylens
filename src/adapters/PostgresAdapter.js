function setupPostgreSQL() {
  setTimeout(() => {
    try {
      const querylens = require('../../index');
      const instance = querylens.getQueryLens();
      
      if (!instance) {
        console.error('❌ QueryLens not initialized. Call initQueryLens() first.');
        return;
      }

      const pg = require('pg');
      
      // Patch pg.Client
      const originalClientQuery = pg.Client.prototype.query;
      pg.Client.prototype.query = function(text, params, callback) {
        const startTime = Date.now();
        const endpoint = getEndpointInfo(); 
        
        let sql = text;
        let values = params;
        let cb = callback;

        if (typeof text === 'object') {
          sql = text.text || text.query;
          values = text.values;
          cb = params;
        } else if (typeof params === 'function') {
          cb = params;
          values = undefined;
        }

        const result = originalClientQuery.call(this, text, params, callback);

        if (result && typeof result.then === 'function') {
          return result
            .then(res => {
              instance.logQuery({
                sql: sql,
                params: values,
                startTime: startTime,
                duration: Date.now() - startTime,
                type: 'postgresql',
                adapter: 'pg.Client',
                endpoint: endpoint, // Add endpoint
                success: true,
                rowCount: res.rowCount || 0,
                response: {
                  command: res.command,
                  rowCount: res.rowCount,
                  data: res.rows ? res.rows.slice(0, 3) : []
                }
              });
              return res;
            })
            .catch(error => {
              instance.logQuery({
                sql: sql, params: values, startTime: startTime,
                duration: Date.now() - startTime, type: 'postgresql',
                adapter: 'pg.Client', endpoint: endpoint, // Add endpoint
                success: false, error: error.message
              });
              throw error;
            });
        }

        return result;
      };
      
      // Patch pg.Pool (similar changes)
      const originalPoolQuery = pg.Pool.prototype.query;
      pg.Pool.prototype.query = function(text, params, callback) {
        const startTime = Date.now();
        const endpoint = getEndpointInfo(); // Add endpoint capture
        
        let sql = text;
        let values = params;

        if (typeof text === 'object') {
          sql = text.text || text.query;
          values = text.values;
        } else if (typeof params === 'function') {
          values = undefined;
        }

        const result = originalPoolQuery.call(this, text, params, callback);

        if (result && typeof result.then === 'function') {
          return result
            .then(res => {
              instance.logQuery({
                sql: sql, params: values, startTime: startTime,
                duration: Date.now() - startTime, type: 'postgresql',
                adapter: 'pg.Pool', endpoint: endpoint, // Add endpoint
                success: true, rowCount: res.rowCount || 0,
                response: { command: res.command, rowCount: res.rowCount, data: res.rows ? res.rows.slice(0, 3) : [] }
              });
              return res;
            })
            .catch(error => {
              instance.logQuery({
                sql: sql, params: values, startTime: startTime,
                duration: Date.now() - startTime, type: 'postgresql',
                adapter: 'pg.Pool', endpoint: endpoint, // Add endpoint
                success: false, error: error.message
              });
              throw error;
            });
        }

        return result;
      };

      console.log('✅ PostgreSQL setup complete');
    } catch (error) {
      console.log('📝 PostgreSQL not available:', error.message);
    }
  }, 100);

  // Endpoint detection function for PostgreSQL
  function getEndpointInfo() {
    try {
      const stack = new Error().stack;
      const stackLines = stack.split('\n');
      
      // Look for NestJS controllers
      for (let line of stackLines) {
        if (line.includes('Controller') && !line.includes('node_modules')) {
          const match = line.match(/(\w+Controller)\.(\w+)/);
          if (match) {
            return `${match[1]}.${match[2]}`;
          }
        }
        
        // Look for Express routes
        if (line.includes('/api/')) {
          const match = line.match(/(\/api\/[^\s)]+)/);
          if (match) {
            return match[1];
          }
        }
      }
      
      // Try to get HTTP request context
      if (typeof process !== 'undefined' && process.domain && process.domain.req) {
        const req = process.domain.req;
        return `${req.method} ${req.route?.path || req.url}`;
      }
      
      return null;
    } catch (error) {
      return null;
    }
  }
}

module.exports = setupPostgreSQL;