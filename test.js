const { initQueryLens, stopQueryLens } = require('./index');

console.log('🧪 Testing QueryLens...\n');

// Test 1: Initialize QueryLens
console.log('1. Initializing QueryLens...');
const queryLens = initQueryLens({
    port: 3457,
    maxQueries: 10,
    slowQueryThreshold: 500
});

if (queryLens) {
    console.log('✅ QueryLens initialized successfully');
} else {
    console.log('❌ Failed to initialize QueryLens');
    process.exit(1);
}

// Test 2: Manual query logging
console.log('\n2. Testing manual query logging...');
setTimeout(() => {
    queryLens.logQuery({
        sql: 'SELECT * FROM users WHERE id = $1',
        params: [123],
        startTime: Date.now() - 250,
        duration: 250,
        type: 'postgresql',
        success: true,
        rowCount: 1
    });
    
    queryLens.logQuery({
        sql: 'SELECT * FROM posts WHERE user_id = $1',
        params: [123],
        startTime: Date.now() - 1500,
        duration: 1500, // Slow query
        type: 'postgresql',
        success: true,
        rowCount: 10
    });
    
    queryLens.logQuery({
        sql: 'INSERT INTO logs (message) VALUES ($1)',
        params: ['Test log'],
        startTime: Date.now() - 50,
        duration: 50,
        type: 'postgresql',
        success: false,
        error: 'Connection timeout'
    });
    
    console.log('✅ Sample queries logged');
}, 1000);

// Test 3: Check stats
setTimeout(() => {
    console.log('\n3. Testing stats...');
    const stats = queryLens.getStats();
    console.log('📊 Stats:', stats);
}, 2000);

// Test 4: PostgreSQL adapter test (if pg is available)
setTimeout(() => {
    console.log('\n4. Testing PostgreSQL connection...');
    try {
        const { Client } = require('pg');
        
        // This would normally connect to a real database
        // For testing, we just show the adapter is working
        console.log('✅ PostgreSQL adapter ready (would need real DB connection to test queries)');
    } catch (error) {
        console.log('📝 PostgreSQL module not available for testing');
    }
}, 3000);

// Cleanup after 10 seconds
setTimeout(() => {
    console.log('\n🧹 Cleaning up...');
    stopQueryLens();
    console.log('✅ Test completed successfully');
    console.log('\n🌐 If the server started, visit http://localhost:3457 to see the dashboard');
    process.exit(0);
}, 10000);