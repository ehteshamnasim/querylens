const { initQueryLens } = require('./index');

console.log('🔍 Starting QueryLens Server...\n');

// Start QueryLens server that stays running
const queryLens = initQueryLens({
    port: 3457,
    maxQueries: 100,
    slowQueryThreshold: 500
});

if (!queryLens) {
    console.log('❌ Failed to start QueryLens');
    process.exit(1);
}

// Simulate queries every 3 seconds for demo
let queryCount = 0;
const simulateQueries = () => {
    queryCount++;
    
    // Random query types
    const queries = [
        {
            sql: 'SELECT * FROM users WHERE id = $1',
            params: [Math.floor(Math.random() * 1000)],
            duration: Math.floor(Math.random() * 300) + 50,
            type: 'postgresql',
            success: true,
            rowCount: 1
        },
        {
            sql: 'SELECT * FROM posts WHERE user_id = $1 ORDER BY created_at DESC',
            params: [Math.floor(Math.random() * 100)],
            duration: Math.floor(Math.random() * 800) + 100,
            type: 'postgresql', 
            success: true,
            rowCount: Math.floor(Math.random() * 20)
        },
        {
            sql: 'UPDATE users SET last_login = NOW() WHERE id = $1',
            params: [Math.floor(Math.random() * 1000)],
            duration: Math.floor(Math.random() * 200) + 25,
            type: 'postgresql',
            success: true,
            rowCount: 1
        },
        {
            sql: 'INSERT INTO logs (user_id, action, timestamp) VALUES ($1, $2, $3)',
            params: [123, 'login', new Date()],
            duration: Math.floor(Math.random() * 150) + 30,
            type: 'postgresql',
            success: Math.random() > 0.1, // 10% chance of failure
            rowCount: 1
        }
    ];
    
    // Add some slow queries occasionally
    if (Math.random() < 0.2) { // 20% chance
        queries.push({
            sql: 'SELECT * FROM big_table WHERE some_field LIKE $1',
            params: ['%search%'],
            duration: Math.floor(Math.random() * 2000) + 1000, // 1-3 seconds
            type: 'postgresql',
            success: true,
            rowCount: Math.floor(Math.random() * 1000)
        });
    }
    
    // Pick random query
    const query = queries[Math.floor(Math.random() * queries.length)];
    
    // Add error occasionally
    if (!query.success) {
        query.error = 'Connection timeout';
        query.rowCount = 0;
    }
    
    // Log the query
    queryLens.logQuery({
        ...query,
        startTime: Date.now() - query.duration,
        timestamp: Date.now()
    });
    
    console.log(`📊 Query ${queryCount}: ${query.sql.substring(0, 50)}... (${query.duration}ms)`);
};

// Start simulating queries
console.log('🎬 Starting query simulation...');
simulateQueries(); // First query immediately
setInterval(simulateQueries, 3000); // Then every 3 seconds

console.log('✅ QueryLens Server running!');
console.log(`🌐 Dashboard: http://localhost:3457`);
console.log('📊 New queries every 3 seconds');
console.log('🛑 Press Ctrl+C to stop\n');

// Graceful shutdown
process.on('SIGINT', () => {
    console.log('\n🛑 Stopping QueryLens Server...');
    queryLens.stop();
    console.log('✅ Server stopped');
    process.exit(0);
});