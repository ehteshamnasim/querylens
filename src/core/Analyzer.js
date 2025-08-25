class Analyzer {
  constructor(config) {
    this.config = config;
    this.queryHistory = [];
    this.maxHistory = 100;
  }

  /**
   * Analyze a query for performance issues
   */
  analyzeQuery(query) {
    const warnings = [];
    const analysis = {
      isSlowQuery: false,
      warnings: [],
      score: 100,
      suggestions: []
    };

    // Check for slow query
    if (query.duration > this.config.get('slowQueryThreshold')) {
      analysis.isSlowQuery = true;
      warnings.push(`Slow query: ${query.duration}ms (threshold: ${this.config.get('slowQueryThreshold')}ms)`);
      analysis.score -= 30;
    }

    // Check for SELECT *
    if (query.sql && query.sql.toLowerCase().includes('select *')) {
      warnings.push('Using SELECT * can be inefficient');
      analysis.suggestions.push('Consider selecting only needed columns');
      analysis.score -= 10;
    }

    // Check for missing WHERE clause in UPDATE/DELETE
    if (query.sql) {
      const lowerSql = query.sql.toLowerCase();
      if ((lowerSql.includes('update ') || lowerSql.includes('delete ')) && 
          !lowerSql.includes('where ')) {
        warnings.push('UPDATE/DELETE without WHERE clause detected');
        analysis.score -= 50;
      }
    }

    // Check for potential N+1 queries
    if (this.config.get('detectN1')) {
      const n1Detection = this._detectN1Query(query);
      if (n1Detection.isN1) {
        warnings.push('Potential N+1 query detected');
        analysis.suggestions.push('Consider using JOIN or batch queries');
        analysis.score -= 20;
      }
    }

    // Add to history for N+1 detection
    this._addToHistory(query);

    analysis.warnings = warnings;
    return analysis;
  }

  /**
   * Detect potential N+1 queries
   */
  _detectN1Query(query) {
    const recentQueries = this.queryHistory.slice(-10);
    const similarQueries = recentQueries.filter(q => 
      this._areSimilarQueries(q.sql, query.sql)
    );

    return {
      isN1: similarQueries.length >= 3,
      count: similarQueries.length
    };
  }

  /**
   * Check if two queries are similar (potential N+1)
   */
  _areSimilarQueries(sql1, sql2) {
    if (!sql1 || !sql2) return false;
    
    // Remove parameters and normalize
    const normalize = (sql) => {
      return sql.toLowerCase()
        .replace(/\$\d+/g, '?')  // PostgreSQL parameters
        .replace(/\?/g, '?')     // Generic parameters
        .replace(/\d+/g, 'N')    // Numbers
        .replace(/\s+/g, ' ')    // Multiple spaces
        .trim();
    };

    return normalize(sql1) === normalize(sql2);
  }

  /**
   * Add query to history for analysis
   */
  _addToHistory(query) {
    this.queryHistory.push({
      sql: query.sql,
      timestamp: query.timestamp,
      duration: query.duration
    });

    // Keep only recent history
    if (this.queryHistory.length > this.maxHistory) {
      this.queryHistory.shift();
    }
  }

  /**
   * Get analysis summary
   */
  getAnalysisSummary() {
    const totalQueries = this.queryHistory.length;
    const slowQueries = this.queryHistory.filter(q => 
      q.duration > this.config.get('slowQueryThreshold')
    ).length;

    return {
      totalQueries,
      slowQueries,
      averageDuration: totalQueries > 0 ? 
        this.queryHistory.reduce((sum, q) => sum + q.duration, 0) / totalQueries : 0
    };
  }
}

module.exports = Analyzer;