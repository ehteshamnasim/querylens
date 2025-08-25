function setupTypeORM() {
  setTimeout(() => {
    try {
      const querylens = require('../../index');
      const instance = querylens.getQueryLens();
      
      if (!instance) {
        console.error('❌ QueryLens not initialized. Call initQueryLens() first.');
        return;
      }
      
      // Try to require TypeORM from user's project
      const projectRoot = process.cwd();
      const typeormPath = require.resolve('typeorm', { paths: [projectRoot] });
      const typeorm = require(typeormPath);
      
      console.log('✅ Found TypeORM in user project');
      
      if (typeorm.DataSource && typeorm.DataSource.prototype.query) {
        const originalQuery = typeorm.DataSource.prototype.query;
        
        typeorm.DataSource.prototype.query = async function(queryText, parameters) {
          const startTime = Date.now();
          
          // Get endpoint info
          const endpoint = getEndpointInfo();
          
          try {
            const result = await originalQuery.call(this, queryText, parameters);
            
            const queryData = {
              sql: queryText,
              params: parameters,
              startTime: startTime,
              duration: Date.now() - startTime,
              type: 'typeorm',
              adapter: 'TypeORM.DataSource',
              endpoint: endpoint,
              success: true,
              rowCount: Array.isArray(result) ? result.length : 1,
              response: { 
                rowCount: Array.isArray(result) ? result.length : 1,
                data: Array.isArray(result) ? result.slice(0, 3) : result 
              }
            };

            // Add to trace if tracing is enabled
            const enhancedQuery = instance.tracer ? 
              instance.tracer.addQuery(queryData) : queryData;

            instance.logQuery(enhancedQuery);
            return result;
          } catch (error) {
            const queryData = {
              sql: queryText,
              params: parameters,
              startTime: startTime,
              duration: Date.now() - startTime,
              type: 'typeorm',
              adapter: 'TypeORM.DataSource',
              endpoint: endpoint,
              success: false,
              error: error.message
            };

            const enhancedQuery = instance.tracer ? 
              instance.tracer.addQuery(queryData) : queryData;

            instance.logQuery(enhancedQuery);
            throw error;
          }
        };
        
        console.log('✅ TypeORM setup complete');
      }
      
    } catch (error) {
      console.log('📝 TypeORM not available in user project:', error.message);
    }
  }, 1000);

  // Function to capture endpoint information
  function getEndpointInfo() {
    try {
      const stack = new Error().stack;
      const stackLines = stack.split('\n');
      
      // Look for route handlers in the stack
      for (let line of stackLines) {
        // Look for common patterns
        if (line.includes('Controller') && line.includes('.') && !line.includes('node_modules')) {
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
      
      return null;
    } catch (error) {
      return null;
    }
  }
}

module.exports = setupTypeORM;