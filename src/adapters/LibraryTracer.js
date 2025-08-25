function setupLibraryTracing(queryLens) {
  console.log('🔧 Setting up library tracing...');

  // Trace Axios requests
  try {
    const axios = require('axios');
    
    // Request interceptor
    axios.interceptors.request.use(config => {
      if (queryLens.tracer) {
        const url = config.url || '';
        const method = (config.method || 'get').toUpperCase();
        config._queryLensSpan = queryLens.tracer.addSpan(
          `HTTP ${method} ${url}`,
          'http_client',
          { 
            url: url, 
            method: method,
            baseURL: config.baseURL 
          }
        );
      }
      return config;
    }, error => {
      return Promise.reject(error);
    });

    // Response interceptor
    axios.interceptors.response.use(
      response => {
        if (response.config._queryLensSpan) {
          queryLens.tracer.endSpan(response.config._queryLensSpan, {
            status: response.status,
            statusText: response.statusText,
            dataSize: JSON.stringify(response.data || {}).length
          });
        }
        return response;
      },
      error => {
        if (error.config?._queryLensSpan) {
          queryLens.tracer.endSpan(error.config._queryLensSpan, null, error);
        }
        return Promise.reject(error);
      }
    );

    console.log('✅ Axios HTTP requests will be traced');
  } catch (error) {
    console.log('📝 Axios not found, skipping HTTP client tracing');
  }

  // Trace Redis calls
  try {
    const redis = require('redis');
    
    // Patch createClient
    const originalCreateClient = redis.createClient;
    redis.createClient = function(...args) {
      const client = originalCreateClient.apply(this, args);
      
      // Wrap common Redis commands
      const redisCommands = ['get', 'set', 'del', 'exists', 'hget', 'hset', 'lpush', 'rpush', 'lpop', 'rpop'];
      
      redisCommands.forEach(command => {
        if (client[command]) {
          const originalCommand = client[command];
          client[command] = function(...args) {
            if (queryLens.tracer) {
              const span = queryLens.tracer.addSpan(
                `REDIS ${command.toUpperCase()}`,
                'redis',
                { 
                  command: command,
                  key: args[0],
                  argsCount: args.length
                }
              );

              const result = originalCommand.apply(this, args);
              
              if (result && typeof result.then === 'function') {
                return result
                  .then(res => {
                    queryLens.tracer.endSpan(span, res);
                    return res;
                  })
                  .catch(err => {
                    queryLens.tracer.endSpan(span, null, err);
                    throw err;
                  });
              } else {
                queryLens.tracer.endSpan(span, result);
                return result;
              }
            }
            
            return originalCommand.apply(this, args);
          };
        }
      });
      
      return client;
    };

    console.log('✅ Redis commands will be traced');
  } catch (error) {
    console.log('📝 Redis not found, skipping Redis tracing');
  }

  // Trace file system operations
  try {
    const fs = require('fs').promises;
    
    if (fs.readFile) {
      const originalReadFile = fs.readFile;
      fs.readFile = async function(path, options) {
        if (queryLens.tracer) {
          const span = queryLens.tracer.addSpan(`FS readFile`, 'filesystem', {
            path: typeof path === 'string' ? path : 'buffer',
            operation: 'read'
          });
          
          try {
            const result = await originalReadFile.call(this, path, options);
            queryLens.tracer.endSpan(span, { size: result?.length || 0 });
            return result;
          } catch (error) {
            queryLens.tracer.endSpan(span, null, error);
            throw error;
          }
        }
        
        return originalReadFile.call(this, path, options);
      };
    }

    if (fs.writeFile) {
      const originalWriteFile = fs.writeFile;
      fs.writeFile = async function(path, data, options) {
        if (queryLens.tracer) {
          const span = queryLens.tracer.addSpan(`FS writeFile`, 'filesystem', {
            path: typeof path === 'string' ? path : 'buffer',
            operation: 'write',
            dataSize: data?.length || 0
          });
          
          try {
            const result = await originalWriteFile.call(this, path, data, options);
            queryLens.tracer.endSpan(span, result);
            return result;
          } catch (error) {
            queryLens.tracer.endSpan(span, null, error);
            throw error;
          }
        }
        
        return originalWriteFile.call(this, path, data, options);
      };
    }

    console.log('✅ File system operations will be traced');
  } catch (error) {
    console.log('📝 File system tracing setup failed');
  }

  console.log('🔧 Library tracing setup complete');
}

module.exports = setupLibraryTracing;