function setupMySQL() {
  setTimeout(() => {
    try {
      const querylens = require('../../index');
      const instance = querylens.getQueryLens();
      
      if (!instance) {
        console.error('❌ QueryLens not initialized. Call initQueryLens() first.');
        return;
      }

      const mysql2 = require('mysql2');
      
      if (mysql2.Connection) {
        const originalQuery = mysql2.Connection.prototype.query;
        const originalExecute = mysql2.Connection.prototype.execute;
        
        mysql2.Connection.prototype.query = function(sql, params, callback) {
          const startTime = Date.now();
          const endpoint = getEndpointInfo(); 
          const result = originalQuery.call(this, sql, params, callback);
          
          if (result && typeof result.then === 'function') {
            return result
              .then(([rows, fields]) => {
                instance.logQuery({
                  sql: sql, params: params, startTime: startTime,
                  duration: Date.now() - startTime, type: 'mysql2',
                  adapter: 'mysql2.query', endpoint: endpoint, 
                  success: true,
                  rowCount: Array.isArray(rows) ? rows.length : rows.affectedRows || 0,
                  response: {
                    rowCount: Array.isArray(rows) ? rows.length : rows.affectedRows || 0,
                    data: Array.isArray(rows) ? rows.slice(0, 3) : rows,
                    fields: fields
                  }
                });
                return [rows, fields];
              })
              .catch(error => {
                instance.logQuery({
                  sql: sql, params: params, startTime: startTime,
                  duration: Date.now() - startTime, type: 'mysql2',
                  adapter: 'mysql2.query', endpoint: endpoint, // Add endpoint
                  success: false, error: error.message
                });
                throw error;
              });
          }
          return result;
        };
        
        if (originalExecute) {
          mysql2.Connection.prototype.execute = function(sql, params, callback) {
            const startTime = Date.now();
            const endpoint = getEndpointInfo(); // Add endpoint capture
            const result = originalExecute.call(this, sql, params, callback);
            
            if (result && typeof result.then === 'function') {
              return result
                .then(([rows, fields]) => {
                  instance.logQuery({
                    sql: sql, params: params, startTime: startTime,
                    duration: Date.now() - startTime, type: 'mysql2',
                    adapter: 'mysql2.execute', endpoint: endpoint, // Add endpoint
                    success: true,
                    rowCount: Array.isArray(rows) ? rows.length : rows.affectedRows || 0,
                    response: { rowCount: Array.isArray(rows) ? rows.length : rows.affectedRows || 0, data: Array.isArray(rows) ? rows.slice(0, 3) : rows, fields: fields }
                  });
                  return [rows, fields];
                })
                .catch(error => {
                  instance.logQuery({
                    sql: sql, params: params, startTime: startTime,
                    duration: Date.now() - startTime, type: 'mysql2',
                    adapter: 'mysql2.execute', endpoint: endpoint, // Add endpoint
                    success: false, error: error.message
                  });
                  throw error;
                });
            }
            return result;
          };
        }
      }
      
      console.log('✅ MySQL2 setup complete');
    } catch (error) {
      // Try original mysql with same endpoint capture...
      console.log('📝 MySQL not available:', error.message);
    }
  }, 100);

  // Same endpoint detection function as PostgreSQL
  function getEndpointInfo() {
    try {
      const stack = new Error().stack;
      const stackLines = stack.split('\n');
      
      for (let line of stackLines) {
        if (line.includes('Controller') && !line.includes('node_modules')) {
          const match = line.match(/(\w+Controller)\.(\w+)/);
          if (match) {
            return `${match[1]}.${match[2]}`;
          }
        }
        
        if (line.includes('/api/')) {
          const match = line.match(/(\/api\/[^\s)]+)/);
          if (match) {
            return match[1];
          }
        }
      }
      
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

module.exports = setupMySQL;