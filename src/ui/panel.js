class QueryLensPanel {
    constructor() {
        this.activities = [];
        this.filteredActivities = [];
        this.selectedItem = null;
        this.isConnected = false;
        this.eventSource = null;
        
        this.initializeElements();
        this.bindEvents();
        this.startPolling();
        
        console.log('🔍 QueryLens Panel initialized with drawer UI');
    }

    initializeElements() {
        // Status elements
        this.statusElement = document.getElementById('status');
        this.totalCountElement = document.getElementById('totalCount');
        this.traceCountElement = document.getElementById('traceCount');
        this.queryCountElement = document.getElementById('queryCount');
        
        // Filter elements
        this.searchInput = document.getElementById('searchInput');
        this.typeFilter = document.getElementById('typeFilter');
        this.statusFilter = document.getElementById('statusFilter');
        this.durationFilter = document.getElementById('durationFilter');
        this.durationLabel = document.getElementById('durationLabel');
        
        // Action buttons
        this.clearBtn = document.getElementById('clearBtn');
        this.exportBtn = document.getElementById('exportBtn');
        
        // List and drawer
        this.activityList = document.getElementById('activityList');
        this.drawer = document.getElementById('drawer');
        this.drawerTitle = document.getElementById('drawerTitle');
        this.drawerClose = document.getElementById('drawerClose');
        this.drawerBody = document.getElementById('drawerBody');
        
        // Drawer tabs
        this.detailsTab = document.getElementById('detailsTab');
        this.queryTab = document.getElementById('queryTab');
        this.traceTab = document.getElementById('traceTab');
        this.responseTab = document.getElementById('responseTab');
    }

    bindEvents() {
        // Filter events
        this.searchInput?.addEventListener('input', () => this.applyFilters());
        this.typeFilter?.addEventListener('change', () => this.applyFilters());
        this.statusFilter?.addEventListener('change', () => this.applyFilters());
        this.durationFilter?.addEventListener('input', (e) => {
            if (this.durationLabel) {
                this.durationLabel.textContent = e.target.value + 'ms';
            }
            this.applyFilters();
        });
        
        // Button events
        this.clearBtn?.addEventListener('click', () => this.clearAll());
        this.exportBtn?.addEventListener('click', () => this.exportData());
        
        // Drawer events
        this.drawerClose?.addEventListener('click', () => this.closeDrawer());
        
        // Tab events
        this.detailsTab?.addEventListener('click', () => this.showTab('details'));
        this.queryTab?.addEventListener('click', () => this.showTab('query'));
        this.traceTab?.addEventListener('click', () => this.showTab('trace'));
        this.responseTab?.addEventListener('click', () => this.showTab('response'));
        
        // Keyboard events
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeDrawer();
            }
        });
    }

    async startPolling() {
        try {
            await this.fetchCombinedData();
            this.updateConnectionStatus(true);
            this.startSSE();
        } catch (error) {
            console.error('Failed to connect to QueryLens server:', error);
            this.updateConnectionStatus(false);
            setTimeout(() => this.startPolling(), 5000);
        }
    }

    async fetchCombinedData() {
        try {
            const response = await fetch('/api/combined?t=' + Date.now());
            const result = await response.json();
            
            if (result.success && result.data) {
                this.activities = result.data;
                this.applyFilters();
                this.updateStats();
            }
        } catch (error) {
            console.error('Failed to fetch data:', error);
            throw error;
        }
    }

    startSSE() {
        if (this.eventSource) {
            this.eventSource.close();
        }
        
        console.log('🔗 Connecting to QueryLens real-time stream...');
        
        this.eventSource = new EventSource('/api/events');
        
        this.eventSource.onopen = () => {
            console.log('🔥 Real-time connection established');
            this.updateConnectionStatus(true);
        };
        
        this.eventSource.onmessage = (event) => {
            try {
                const message = JSON.parse(event.data);
                
                if (message.type === 'query') {
                    const newActivity = {
                        type: 'query',
                        id: message.data.id,
                        timestamp: message.data.timestamp,
                        data: message.data
                    };
                    
                    if (!this.activities.find(a => a.id === newActivity.id)) {
                        this.activities.unshift(newActivity);
                        this.applyFilters();
                        this.updateStats();
                        this.showNotification('New query captured');
                    }
                } else if (message.type === 'trace') {
                    const newActivity = {
                        type: 'trace',
                        id: message.data.id,
                        timestamp: message.data.timestamp,
                        data: message.data
                    };
                    
                    if (!this.activities.find(a => a.id === newActivity.id)) {
                        this.activities.unshift(newActivity);
                        this.applyFilters();
                        this.updateStats();
                        this.showNotification('New trace captured');
                    }
                }
            } catch (error) {
                console.error('Error processing SSE message:', error);
            }
        };
        
        this.eventSource.onerror = (error) => {
            console.error('❌ SSE connection error:', error);
            this.updateConnectionStatus(false);
            
            if (this.eventSource) {
                this.eventSource.close();
                this.eventSource = null;
            }
            
            setTimeout(() => {
                console.log('🔄 Reconnecting to QueryLens...');
                this.startSSE();
            }, 3000);
        };
    }

    applyFilters() {
        const searchTerm = this.searchInput?.value.toLowerCase() || '';
        const typeFilter = this.typeFilter?.value || '';
        const statusFilter = this.statusFilter?.value || '';
        const maxDuration = parseInt(this.durationFilter?.value || '5000');
        
        this.filteredActivities = this.activities.filter(activity => {
            // Search filter
            if (searchTerm) {
                const searchableText = activity.type === 'trace' ? 
                    `${activity.data.request.method} ${activity.data.request.url}` :
                    activity.data.sql || '';
                if (!searchableText.toLowerCase().includes(searchTerm)) {
                    return false;
                }
            }
            
            // Type filter
            if (typeFilter && activity.type !== typeFilter) {
                return false;
            }
            
            // Status filter
            if (statusFilter === 'success' && !this.isActivitySuccessful(activity)) {
                return false;
            }
            if (statusFilter === 'error' && this.isActivitySuccessful(activity)) {
                return false;
            }
            
            // Duration filter
            const duration = this.getActivityDuration(activity);
            if (duration > maxDuration) {
                return false;
            }
            
            return true;
        });
        
        this.renderActivities();
    }

    renderActivities() {
        if (this.filteredActivities.length === 0) {
            this.activityList.innerHTML = `
                <div class="empty-state">
                    <div class="empty-icon">📊</div>
                    <h3>No activity found</h3>
                    <p>Try adjusting your filters or execute some database queries.</p>
                </div>
            `;
            return;
        }
        
        const html = this.filteredActivities
            .map(activity => this.renderActivityItem(activity))
            .join('');
        
        this.activityList.innerHTML = html;
    }

    renderActivityItem(activity) {
        const isSuccessful = this.isActivitySuccessful(activity);
        const duration = this.getActivityDuration(activity);
        
        if (activity.type === 'trace') {
            const trace = activity.data;
            return `
                <div class="activity-item trace ${isSuccessful ? 'success' : 'error'}" 
                     onclick="window.selectActivity('${activity.id}')">
                    <div class="activity-header">
                        <div class="activity-type">
                            <span class="trace-method ${trace.request.method.toLowerCase()}">${trace.request.method}</span>
                        </div>
                        <div class="activity-meta">
                            <span class="activity-url">${trace.request.url}</span>
                            <span class="activity-duration ${duration > 1000 ? 'slow' : 'fast'}">${duration}ms</span>
                            <span class="activity-status">${trace.response?.statusCode || 'N/A'}</span>
                            <span class="activity-queries">${trace.queries.length} queries</span>
                            <span class="activity-time">${new Date(trace.timestamp).toLocaleTimeString()}</span>
                        </div>
                    </div>
                    <div class="activity-preview">
                        ${trace.queries.length > 0 ? 
                            `First query: ${trace.queries[0].sql.substring(0, 80)}...` : 
                            'No database queries'
                        }
                    </div>
                </div>
            `;
        } else {
            const query = activity.data;
            return `
                <div class="activity-item query ${isSuccessful ? 'success' : 'error'}" 
                     onclick="window.selectActivity('${activity.id}')">
                    <div class="activity-header">
                        <div class="activity-type">
                            <span class="query-type">${query.type || 'SQL'}</span>
                        </div>
                        <div class="activity-meta">
                            <span class="activity-adapter">${query.adapter || 'Unknown'}</span>
                            <span class="activity-duration ${duration > 1000 ? 'slow' : 'fast'}">${duration}ms</span>
                            <span class="activity-rows">${query.rowCount || 0} rows</span>
                            <span class="activity-time">${new Date(query.timestamp).toLocaleTimeString()}</span>
                        </div>
                    </div>
                    <div class="activity-preview">
                        ${query.sql.substring(0, 100)}...
                    </div>
                </div>
            `;
        }
    }

    selectActivity(activityId) {
        const activity = this.activities.find(a => a.id === activityId);
        if (!activity) return;
        
        this.selectedItem = activity;
        this.openDrawer(activity);
    }

    openDrawer(activity) {
        this.drawer.classList.add('open');
        
        if (activity.type === 'trace') {
            this.drawerTitle.textContent = `${activity.data.request.method} ${activity.data.request.url}`;
            this.detailsTab.style.display = 'block';
            this.traceTab.style.display = 'block';
            this.responseTab.style.display = 'block';
            this.queryTab.style.display = activity.data.queries.length > 0 ? 'block' : 'none';
        } else {
            this.drawerTitle.textContent = `${activity.data.type} Query`;
            this.detailsTab.style.display = 'block';
            this.queryTab.style.display = 'block';
            this.traceTab.style.display = 'none';
            this.responseTab.style.display = activity.data.response ? 'block' : 'none';
        }
        
        this.showTab('details');
    }

    closeDrawer() {
        this.drawer.classList.remove('open');
        this.selectedItem = null;
    }

    showTab(tabName) {
        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.getElementById(tabName + 'Tab')?.classList.add('active');
        
        if (!this.selectedItem) return;
        
        let content = '';
        
        switch (tabName) {
            case 'details':
                content = this.renderDetailsTab(this.selectedItem);
                break;
            case 'query':
                content = this.renderQueryTab(this.selectedItem);
                break;
            case 'trace':
                content = this.renderTraceTab(this.selectedItem);
                break;
            case 'response':
                content = this.renderResponseTab(this.selectedItem);
                break;
        }
        
        this.drawerBody.innerHTML = content;
    }

    renderDetailsTab(activity) {
        if (activity.type === 'trace') {
            const trace = activity.data;
            return `
                <div class="details-content">
                    <div class="detail-section">
                        <h4>Request Overview</h4>
                        <div class="detail-grid">
                            <div class="detail-item">
                                <label>Method:</label>
                                <span class="trace-method ${trace.request.method.toLowerCase()}">${trace.request.method}</span>
                            </div>
                            <div class="detail-item">
                                <label>URL:</label>
                                <span>${trace.request.url}</span>
                            </div>
                            <div class="detail-item">
                                <label>Status:</label>
                                <span class="status-${Math.floor(trace.response?.statusCode / 100) || 2}xx">${trace.response?.statusCode || 'N/A'}</span>
                            </div>
                            <div class="detail-item">
                                <label>Duration:</label>
                                <span class="${trace.totalDuration > 1000 ? 'slow' : 'fast'}">${trace.totalDuration}ms</span>
                            </div>
                            <div class="detail-item">
                                <label>Queries:</label>
                                <span>${trace.queries.length}</span>
                            </div>
                            <div class="detail-item">
                                <label>Spans:</label>
                                <span>${trace.spans.length}</span>
                            </div>
                        </div>
                    </div>
                    
                    ${trace.request.params && Object.keys(trace.request.params).length > 0 ? `
                        <div class="detail-section">
                            <h4>Request Parameters</h4>
                            <pre class="code-block">${JSON.stringify(trace.request.params, null, 2)}</pre>
                        </div>
                    ` : ''}
                    
                    ${trace.request.body ? `
                        <div class="detail-section">
                            <h4>Request Body</h4>
                            <pre class="code-block">${JSON.stringify(trace.request.body, null, 2)}</pre>
                        </div>
                    ` : ''}
                </div>
            `;
        } else {
            const query = activity.data;
            return `
                <div class="details-content">
                    <div class="detail-section">
                        <h4>Query Overview</h4>
                        <div class="detail-grid">
                            <div class="detail-item">
                                <label>Type:</label>
                                <span>${query.type || 'Unknown'}</span>
                            </div>
                            <div class="detail-item">
                                <label>Adapter:</label>
                                <span>${query.adapter || 'Unknown'}</span>
                            </div>
                            <div class="detail-item">
                                <label>Duration:</label>
                                <span class="${query.duration > 1000 ? 'slow' : 'fast'}">${query.duration}ms</span>
                            </div>
                            <div class="detail-item">
                                <label>Success:</label>
                                <span class="${query.success ? 'success' : 'error'}">${query.success ? 'Yes' : 'No'}</span>
                            </div>
                            <div class="detail-item">
                                <label>Rows:</label>
                                <span>${query.rowCount || 0}</span>
                            </div>
                            <div class="detail-item">
                                <label>Endpoint:</label>
                                <span>${query.endpoint || 'Unknown'}</span>
                            </div>
                        </div>
                    </div>
                    
                    ${query.error ? `
                        <div class="detail-section">
                            <h4>Error</h4>
                            <div class="error-message">${query.error}</div>
                        </div>
                    ` : ''}
                    
                    ${query.analysis?.warnings?.length > 0 ? `
                        <div class="detail-section">
                            <h4>Performance Warnings</h4>
                            <ul class="warning-list">
                                ${query.analysis.warnings.map(w => `<li>${w}</li>`).join('')}
                            </ul>
                        </div>
                    ` : ''}
                </div>
            `;
        }
    }

    renderQueryTab(activity) {
        if (activity.type === 'trace') {
            const queries = activity.data.queries;
            return `
                <div class="query-content">
                    <h4>${queries.length} Database Queries</h4>
                    ${queries.map((query, index) => `
                        <div class="query-block">
                            <div class="query-header-small">
                                <span class="query-number">Query ${index + 1}</span>
                                <span class="query-duration ${query.duration > 500 ? 'slow' : 'fast'}">${query.duration}ms</span>
                                <span class="query-rows">${query.rowCount || 0} rows</span>
                            </div>
                            <pre class="sql-code">${this.formatSQL(query.sql)}</pre>
                            ${query.params && query.params.length > 0 ? `
                                <div class="query-params-small">
                                    <strong>Parameters:</strong>
                                    <pre class="code-block-small">${JSON.stringify(query.params, null, 2)}</pre>
                                </div>
                            ` : ''}
                        </div>
                    `).join('')}
                </div>
            `;
        } else {
            const query = activity.data;
            return `
                <div class="query-content">
                    <h4>SQL Query</h4>
                    <pre class="sql-code">${this.formatSQL(query.sql)}</pre>
                    
                    ${query.params && query.params.length > 0 ? `
                        <div class="detail-section">
                            <h4>Parameters</h4>
                            <pre class="code-block">${JSON.stringify(query.params, null, 2)}</pre>
                        </div>
                    ` : ''}
                </div>
            `;
        }
    }

    renderTraceTab(activity) {
        if (activity.type !== 'trace') return '<p>No trace data available</p>';
        
        const trace = activity.data;
        return `
            <div class="trace-content">
                <h4>Execution Timeline</h4>
                <div class="timeline">
                    ${trace.flow.map((step, index) => `
                        <div class="timeline-item ${step.type}">
                            <div class="timeline-marker">
                                <span class="timeline-icon">${step.type === 'query' ? '🗃️' : '⚡'}</span>
                                <span class="timeline-number">${index + 1}</span>
                            </div>
                            <div class="timeline-content">
                                <div class="timeline-header">
                                    <span class="timeline-name">${step.name}</span>
                                    <span class="timeline-duration ${step.duration > 500 ? 'slow' : 'fast'}">${step.duration || 0}ms</span>
                                    <span class="timeline-success ${step.success ? 'success' : 'error'}">${step.success ? '✅' : '❌'}</span>
                                </div>
                                ${step.type === 'query' ? `
                                    <div class="timeline-details">
                                        <pre class="sql-preview">${step.sql}</pre>
                                        ${step.rowCount ? `<span class="row-count">${step.rowCount} rows returned</span>` : ''}
                                    </div>
                                    ` : ''}
                                ${step.error ? `<div class="timeline-error">Error: ${step.error}</div>` : ''}
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>
        `;
    }

    renderResponseTab(activity) {
        let responseData;
        
        if (activity.type === 'trace') {
            responseData = activity.data.response;
        } else {
            responseData = activity.data.response;
        }
        
        if (!responseData) {
            return '<p>No response data available</p>';
        }
        
        return `
            <div class="response-content">
                <h4>Response Data</h4>
                
                ${responseData.statusCode ? `
                    <div class="detail-section">
                        <h5>HTTP Response</h5>
                        <div class="detail-grid">
                            <div class="detail-item">
                                <label>Status Code:</label>
                                <span class="status-${Math.floor(responseData.statusCode / 100)}xx">${responseData.statusCode}</span>
                            </div>
                            <div class="detail-item">
                                <label>Duration:</label>
                                <span>${responseData.duration || 0}ms</span>
                            </div>
                        </div>
                    </div>
                ` : ''}
                
                ${responseData.data ? `
                    <div class="detail-section">
                        <h5>Query Results</h5>
                        <div class="response-summary">
                            <strong>Rows:</strong> ${responseData.rowCount || 0}
                        </div>
                        <pre class="code-block">${JSON.stringify(responseData.data, null, 2)}</pre>
                    </div>
                ` : ''}
                
                ${responseData.error ? `
                    <div class="detail-section">
                        <h5>Error Details</h5>
                        <div class="error-message">${responseData.error}</div>
                    </div>
                ` : ''}
            </div>
        `;
    }

    // Helper methods
    isActivitySuccessful(activity) {
        if (activity.type === 'trace') {
            return !activity.data.response?.statusCode || activity.data.response.statusCode < 400;
        } else {
            return activity.data.success !== false;
        }
    }

    getActivityDuration(activity) {
        if (activity.type === 'trace') {
            return activity.data.totalDuration || 0;
        } else {
            return activity.data.duration || 0;
        }
    }

    formatSQL(sql) {
        if (!sql) return '';
        
        return sql
            .replace(/\b(SELECT|FROM|WHERE|JOIN|LEFT JOIN|RIGHT JOIN|INNER JOIN|ORDER BY|GROUP BY|HAVING|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH|UNION|CASE|WHEN|THEN|END|AS|DISTINCT|COUNT|SUM|AVG|MIN|MAX|LIMIT|OFFSET|INTO|VALUES|SET)\b/gi, '<span class="sql-keyword">$1</span>')
            .replace(/\b(AND|OR|NOT|IN|EXISTS|BETWEEN|LIKE|IS|NULL|TRUE|FALSE|ON|USING)\b/gi, '<span class="sql-operator">$1</span>')
            .replace(/\b(\d+)\b/g, '<span class="sql-number">$1</span>')
            .replace(/'([^']*)'/g, '<span class="sql-string">\'$1\'</span>')
            .replace(/\$(\d+)/g, '<span class="sql-param">$$$1</span>');
    }

    updateStats() {
        const total = this.activities.length;
        const traces = this.activities.filter(a => a.type === 'trace').length;
        const queries = this.activities.filter(a => a.type === 'query').length;
        
        if (this.totalCountElement) this.totalCountElement.textContent = total;
        if (this.traceCountElement) this.traceCountElement.textContent = traces;
        if (this.queryCountElement) this.queryCountElement.textContent = queries;
    }

    updateConnectionStatus(connected) {
        this.isConnected = connected;
        const indicator = this.statusElement?.querySelector('.status-indicator');
        const statusText = this.statusElement?.querySelector('span:last-child');
        
        if (indicator && statusText) {
            if (connected) {
                indicator.classList.add('active');
                statusText.textContent = 'Monitoring Active';
            } else {
                indicator.classList.remove('active');
                statusText.textContent = 'Connection Lost';
            }
        }
    }

    showNotification(message) {
        const notification = document.createElement('div');
        notification.className = 'notification';
        notification.textContent = message;
        document.body.appendChild(notification);
        
        setTimeout(() => {
            notification.classList.add('show');
        }, 100);
        
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => {
                if (document.body.contains(notification)) {
                    document.body.removeChild(notification);
                }
            }, 300);
        }, 3000);
    }

    async clearAll() {
        if (confirm('Clear all queries and traces?')) {
            try {
                await Promise.all([
                    fetch('/api/clear', { method: 'POST' }),
                    fetch('/api/clear-traces', { method: 'POST' })
                ]);
                
                this.activities = [];
                this.filteredActivities = [];
                this.renderActivities();
                this.updateStats();
                this.closeDrawer();
                this.showNotification('All data cleared successfully');
            } catch (error) {
                console.error('Failed to clear data:', error);
                this.showNotification('Failed to clear data');
            }
        }
    }

    async exportData() {
        const data = {
            timestamp: new Date().toISOString(),
            totalItems: this.activities.length,
            activities: this.activities
        };
        
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        
        const a = document.createElement('a');
        a.href = url;
        a.download = `querylens-export-${Date.now()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        
        URL.revokeObjectURL(url);
    }
}

// Global functions
let panelInstance = null;

window.selectActivity = function(activityId) {
    if (panelInstance) {
        panelInstance.selectActivity(activityId);
    }
};

// Initialize panel when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    panelInstance = new QueryLensPanel();
});