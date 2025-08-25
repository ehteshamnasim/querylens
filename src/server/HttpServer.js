const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

class HttpServer {
  constructor(config, storage) {
    this.config = config;
    this.storage = storage;
    this.server = null;
    this.port = config.get('port');
  }

  async start() {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        this._handleRequest(req, res);
      });

      // Handle server errors
      this.server.on('error', (err) => {
        if (err.code === 'EADDRINUSE') {
          console.log(`Port ${this.port} busy, trying ${this.port + 1}...`);
          this.port = this.port + 1;
          this.server.listen(this.port);
        } else {
          reject(err);
        }
      });

      this.server.on('listening', () => {
        console.log(`QueryLens dashboard: http://localhost:${this.port}`);
        resolve();
      });

      this.server.listen(this.port);
    });
  }

  stop() {
    return new Promise((resolve) => {
      if (this.server) {
        this.server.close(() => {
          console.log('🛑 HTTP server stopped');
          resolve();
        });
        this.server = null;
      } else {
        resolve();
      }
    });
  }

  _handleRequest(req, res) {
    const parsedUrl = url.parse(req.url, true);
    const pathname = parsedUrl.pathname;

    // Add better error handling
    try {
      // CORS headers
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

      if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
      }


      switch (pathname) {
        case '/':
          this._servePanel(res);
          break;
        case '/api/queries':
          this._serveQueries(res);
          break;
        case '/api/stats':
          this._serveStats(res);
          break;
        case '/panel.css':
          this._serveStaticFile(res, 'panel.css', 'text/css');
          break;
        case '/panel.js':
          this._serveStaticFile(res, 'panel.js', 'application/javascript');
          break;
          case '/api/clear':
        this._clearQueries(req, res);
        break;
        case '/api/delete-files':
        this._deleteFiles(req, res);
        break;
        case '/api/events':
        this._serveEvents(req, res);
        break;
        case '/api/traces':
        this._serveTraces(res);
        break;
        case '/api/clear-traces':
        this._clearTraces(req, res);
        break;
        case '/api/combined':
        this._serveCombined(res);
        break;
        default:
          this._serve404(res);
      }
    } catch (error) {
      console.error('Server error:', error);
      this._serveError(res, error);
    }
  }

  _servePanel(res) {
    const htmlPath = path.join(__dirname, '../ui/panel.html');
    
    if (fs.existsSync(htmlPath)) {
      try {
        const html = fs.readFileSync(htmlPath, 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(html);
      } catch (error) {
        this._serveSimplePanel(res);
      }
    } else {
      this._serveSimplePanel(res);
    }
  }

  _serveCombined(res) {
  try {
    const combined = this.queryLens.getCombinedData();
    
    res.writeHead(200, { 
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache'
    });
    res.end(JSON.stringify({
      success: true,
      data: combined,
      timestamp: Date.now(),
      count: combined.length
    }));
  } catch (error) {
    this._serveError(res, error);
  }
}

_serveEvents(req, res) {
  // Set proper headers for SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Cache-Control',
    'X-Accel-Buffering': 'no' // Disable nginx buffering
  });
  
  // Send initial connection message
  res.write(`data: ${JSON.stringify({ type: 'connected', message: 'SSE connection established' })}\n\n`);
  console.log('🔥 SSE client connected');
  
  // Keep connection alive with heartbeat
  const heartbeat = setInterval(() => {
    try {
      res.write(`data: ${JSON.stringify({ type: 'heartbeat', timestamp: Date.now() })}\n\n`);
    } catch (error) {
      clearInterval(heartbeat);
    }
  }, 30000); // Every 30 seconds
  
  // Listen for new queries from storage
  const sendQuery = (query) => {
    try {
      const message = JSON.stringify({ 
        type: 'query', 
        data: query,
        timestamp: Date.now()
      });
      res.write(`data: ${message}\n\n`);
      console.log('📡 SSE: Query sent to client');
    } catch (error) {
      console.error('SSE: Error sending query:', error);
      this.storage.removeListener('newQuery', sendQuery);
      clearInterval(heartbeat);
    }
  };
  
  // Attach listener
  this.storage.on('newQuery', sendQuery);
  
  // Cleanup on client disconnect
  req.on('close', () => {
    console.log('🔌 SSE client disconnected');
    this.storage.removeListener('newQuery', sendQuery);
    clearInterval(heartbeat);
  });
  
  req.on('error', (error) => {
    console.error('SSE connection error:', error);
    this.storage.removeListener('newQuery', sendQuery);
    clearInterval(heartbeat);
  });
  
  // Handle aborted connections
  req.on('aborted', () => {
    console.log('🔌 SSE client aborted connection');
    this.storage.removeListener('newQuery', sendQuery);
    clearInterval(heartbeat);
  });

    const sendTrace = (trace) => {
    try {
      const message = JSON.stringify({ 
        type: 'trace', 
        data: trace,
        timestamp: Date.now()
      });
      res.write(`data: ${message}\n\n`);
      console.log('📡 SSE: Trace sent to client');
    } catch (error) {
      console.error('SSE: Error sending trace:', error);
    }
  };
  
  // Attach trace listener
  this.storage.on('newTrace', sendTrace);
  
  // Update cleanup
  req.on('close', () => {
    console.log('🔌 SSE client disconnected');
    this.storage.removeListener('newQuery', sendQuery);
    this.storage.removeListener('newTrace', sendTrace);
    clearInterval(heartbeat);
  });
}

  _serveSimplePanel(res) {
    const html = `
    <!DOCTYPE html>
    <html>
    <head>
        <title>QueryLens Dashboard</title>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { 
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
                background: #1e1e1e; color: #e0e0e0; line-height: 1.6; padding: 2rem; 
            }
            h1 { color: #4CAF50; margin-bottom: 2rem; display: flex; align-items: center; gap: 0.5rem; }
            .status { 
                display: flex; align-items: center; gap: 0.5rem; margin-bottom: 2rem; 
                padding: 1rem; background: #2d2d2d; border-radius: 8px; 
            }
            .indicator { 
                width: 12px; height: 12px; border-radius: 50%; background: #4CAF50; 
                animation: pulse 2s infinite; 
            }
            @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
            .stats { 
                display: flex; gap: 2rem; margin-bottom: 2rem; 
            }
            .stat { 
                background: #2d2d2d; padding: 1rem; border-radius: 8px; text-align: center; 
            }
            .stat-value { 
                font-size: 2rem; font-weight: bold; color: #4CAF50; 
            }
            .query { 
                background: #2d2d2d; padding: 1rem; margin: 1rem 0; 
                border-radius: 8px; border-left: 4px solid #4CAF50; 
            }
            .query.slow { border-left-color: #ff9800; }
            .query.error { border-left-color: #f44336; }
            .query-meta { 
                color: #888; font-size: 0.8rem; margin-bottom: 0.5rem;
                display: flex; gap: 1rem; flex-wrap: wrap;
            }
            .query-sql { 
                background: #1e1e1e; padding: 1rem; font-family: 'Consolas', monospace; 
                border-radius: 4px; overflow-x: auto; white-space: pre;
            }
            .empty { 
                text-align: center; color: #666; padding: 4rem; 
            }
            .loading { 
                color: #4CAF50; 
            }
        </style>
    </head>
    <body>
        <h1><span>🔍</span> QueryLens Dashboard</h1>
        
        <div class="status">
            <div class="indicator"></div>
            <span>Monitoring Active</span>
            <span style="margin-left: auto;" id="lastUpdate">Loading...</span>
        </div>
        
        <div class="stats">
            <div class="stat">
                <div class="stat-value" id="totalQueries">0</div>
                <div>Total Queries</div>
            </div>
            <div class="stat">
                <div class="stat-value" id="avgDuration">0ms</div>
                <div>Avg Duration</div>
            </div>
        </div>
        
        <div id="queries" class="loading">Loading queries...</div>
        
        <script>
            let updateCount = 0;
            
            async function loadQueries() {
                try {
                    const response = await fetch('/api/queries?t=' + Date.now()); // Prevent caching
                    const result = await response.json();
                    
                    updateCount++;
                    document.getElementById('lastUpdate').textContent = 
                        \`Updated \${updateCount} times - \${new Date().toLocaleTimeString()}\`;
                    
                    const queries = result.data || [];
                    const queriesDiv = document.getElementById('queries');
                    
                    // Update stats
                    document.getElementById('totalQueries').textContent = queries.length;
                    if (queries.length > 0) {
                        const avgDuration = Math.round(
                            queries.reduce((sum, q) => sum + (q.duration || 0), 0) / queries.length
                        );
                        document.getElementById('avgDuration').textContent = avgDuration + 'ms';
                    }
                    
                    if (queries.length > 0) {
                        queriesDiv.innerHTML = queries.slice(-10).reverse().map(q => {
                            const statusClass = q.success === false ? 'error' : 
                                               q.duration > 500 ? 'slow' : '';
                            return \`
                                <div class="query \${statusClass}">
                                    <div class="query-meta">
                                        <span><strong>\${q.type || 'SQL'}</strong></span>
                                        <span>\${q.duration || 0}ms</span>
                                        <span>\${new Date(q.timestamp).toLocaleTimeString()}</span>
                                        <span>\${q.rowCount ? q.rowCount + ' rows' : ''}</span>
                                        \${q.success === false ? '<span style="color: #f44336;">ERROR</span>' : ''}
                                    </div>
                                    <div class="query-sql">\${q.sql}</div>
                                    \${q.error ? \`<div style="color: #f44336; margin-top: 0.5rem;">Error: \${q.error}</div>\` : ''}
                                </div>
                            \`;
                        }).join('');
                    } else {
                        queriesDiv.innerHTML = \`
                            <div class="empty">
                                <h3>No queries captured yet</h3>
                                <p>Execute database queries in your application to see them here.</p>
                                <p><small>Waiting for queries... (\${updateCount} checks)</small></p>
                            </div>
                        \`;
                    }
                } catch (error) {
                    document.getElementById('queries').innerHTML = 
                        '<div style="color: #f44336;">Error loading queries: ' + error.message + 
                        '<br><small>Check if QueryLens server is running</small></div>';
                    document.getElementById('lastUpdate').textContent = 'Connection Error';
                }
            }
            
            // Load immediately
            loadQueries();
            
            // Then every 2 seconds
            setInterval(loadQueries, 2000);
        </script>
    </body>
    </html>`;
    
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  }

  _serveQueries(res) {
    try {
      const queries = this.storage.getRecentQueries(100);
      
      res.writeHead(200, { 
        'Content-Type': 'application/json',
        'Cache-Control': 'no-cache'
      });
      res.end(JSON.stringify({
        success: true,
        data: queries,
        timestamp: Date.now(),
        count: queries.length
      }));
    } catch (error) {
      this._serveError(res, error);
    }
  }

  _serveStats(res) {
    try {
      const stats = {
        totalQueries: this.storage.getTotalQueries(),
        sessionId: this.storage.sessionId,
        isRunning: true,
        uptime: Date.now() - this.storage.sessionId
      };
      
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        success: true,
        data: stats,
        timestamp: Date.now()
      }));
    } catch (error) {
      this._serveError(res, error);
    }
  }

  _serveStaticFile(res, filename, contentType) {
    const filePath = path.join(__dirname, '../ui', filename);
    
    if (!fs.existsSync(filePath)) {
      this._serve404(res);
      return;
    }
    
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      res.writeHead(200, { 'Content-Type': contentType });
      res.end(content);
    } catch (error) {
      this._serveError(res, error);
    }
  }

  _serve404(res) {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  }

  _serveError(res, error) {
    console.error('HTTP Server Error:', error);
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: false,
      error: error.message
    }));
  }

  _clearQueries(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405);
    res.end();
    return;
  }

  try {
    this.storage.clearQueries();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true }));
  } catch (error) {
    this._serveError(res, error);
  }
}

_serveTraces(res) {
  try {
    const traces = this.storage.getRecentTraces(50);
    
    res.writeHead(200, { 
      'Content-Type': 'application/json',
      'Cache-Control': 'no-cache'
    });
    res.end(JSON.stringify({
      success: true,
      data: traces,
      timestamp: Date.now(),
      count: traces.length
    }));
  } catch (error) {
    this._serveError(res, error);
  }
}

_clearTraces(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405);
    res.end();
    return;
  }

  try {
    this.storage.clearTraces();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true }));
  } catch (error) {
    this._serveError(res, error);
  }
}


_deleteFiles(req, res) {
  if (req.method !== 'POST') {
    res.writeHead(405);
    res.end();
    return;
  }

  try {
    const fs = require('fs');
    const path = require('path');
    
    const queryLensDir = path.join(process.cwd(), '.querylens');
    
    if (fs.existsSync(queryLensDir)) {
      const files = fs.readdirSync(queryLensDir);
      for (const file of files) {
        fs.unlinkSync(path.join(queryLensDir, file));
      }
      
      fs.rmdirSync(queryLensDir);
    }
    
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ 
      success: true, 
      message: 'All QueryLens files deleted' 
    }));
  } catch (error) {
    res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ 
      success: false, 
      error: error.message 
    }));
  }
}

}

module.exports = HttpServer;