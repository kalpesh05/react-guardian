// import { GuardianError, LayoutAnomaly } from './types';

export interface AutoCorrectConfig {
  enabled: boolean;
  autoReload?: boolean;
  whitePageDetection: {
    enabled: boolean;
    threshold: number; // Minimum content height to consider non-white
    checkInterval: number;
  };
  pageBreakDetection: {
    enabled: boolean;
    selectors: string[];
    minHeight: number;
  };
  visualHealing: {
    enabled: boolean;
    strategies: AutoCorrectStrategy[];
  };
  onAutoCorrect?: (action: AutoCorrectAction) => void;
}

export interface AutoCorrectAction {
  type: 'white-page-fix' | 'page-break-fix' | 'layout-heal' | 'content-restore';
  element?: Element;
  description: string;
  timestamp: number;
  success: boolean;
  metadata?: Record<string, any>;
}

export type AutoCorrectStrategy = 
  | 'reload-component'
  | 'restore-content'
  | 'fix-layout'
  | 'inject-fallback'
  | 'retry-render';

export class AutoCorrect {
  private config: AutoCorrectConfig;
  private whitePageCheckInterval?: NodeJS.Timeout;
  private pageBreakObserver?: MutationObserver;
  private visualHealingObserver?: ResizeObserver;
  private isRunning = false;
  private lastContentSnapshot: string = '';
  private contentHistory: string[] = [];

  constructor(config: AutoCorrectConfig) {
    this.config = config;
  }

  /**
   * Start auto-correction monitoring
   */
  start(): void {
    if (this.isRunning || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    
    this.isRunning = true;
    
    if (this.config.whitePageDetection.enabled) {
      this.startWhitePageDetection();
    }
    
    if (this.config.pageBreakDetection.enabled) {
      this.startPageBreakDetection();
    }
    
    if (this.config.visualHealing.enabled) {
      this.startVisualHealing();
    }
  }

  /**
   * Stop auto-correction monitoring
   */
  stop(): void {
    this.isRunning = false;
    
    if (this.whitePageCheckInterval) {
      clearInterval(this.whitePageCheckInterval);
      this.whitePageCheckInterval = undefined;
    }

    if (this.pageBreakObserver) {
      this.pageBreakObserver.disconnect();
      this.pageBreakObserver = undefined;
    }

    if (this.visualHealingObserver) {
      this.visualHealingObserver.disconnect();
      this.visualHealingObserver = undefined;
    }
  }

  /**
   * Start white page detection
   */
  private startWhitePageDetection(): void {
    this.whitePageCheckInterval = setInterval(() => {
      this.checkForWhitePage();
    }, this.config.whitePageDetection.checkInterval);
  }

  /**
   * Check for white page conditions
   */
  private checkForWhitePage(): void {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body) {
      return;
    }

    const body = document.body;
    const html = document.documentElement;
    
    // Check if page has minimal content
    const contentHeight = Math.max(
      body.scrollHeight,
      body.offsetHeight,
      html.clientHeight,
      html.scrollHeight,
      html.offsetHeight
    );
    
    const viewportHeight = window.innerHeight;
    const contentRatio = contentHeight / viewportHeight;
    
    // Check for white page conditions
    if (contentRatio < this.config.whitePageDetection.threshold) {
      this.handleWhitePage();
    }
    
    // Check for completely empty page
    const hasVisibleContent = this.hasVisibleContent();
    if (!hasVisibleContent && contentHeight < 100) {
      this.handleEmptyPage();
    }
  }

  /**
   * Check if page has visible content
   */
  private hasVisibleContent(): boolean {
    const elements = document.querySelectorAll('*');
    let visibleCount = 0;
    
    for (const element of elements) {
      const style = window.getComputedStyle(element);
      if (style.display !== 'none' && 
          style.visibility !== 'hidden' && 
          style.opacity !== '0' &&
          element.textContent?.trim()) {
        visibleCount++;
        if (visibleCount > 3) return true; // Enough content found
      }
    }
    
    return false;
  }

  /**
   * Handle white page detection
   */
  private handleWhitePage(): void {
    // console.warn('White page detected - attempting auto-correction');
    
    // Try to restore from content history
    if (this.contentHistory.length > 0) {
      this.restoreFromHistory();
      return;
    }
    
    // Try to reload the page
    this.attemptPageReload();
  }

  /**
   * Handle completely empty page
   */
  private handleEmptyPage(): void {
    if (!this.config.autoReload) {
      this.reportAutoCorrect({
        type: 'white-page-fix',
        description: 'Empty page detected (autoReload disabled)',
        timestamp: Date.now(),
        success: false
      });
      return;
    }

    // Try to inject fallback content
    this.injectFallbackContent();
    
    // Try to reload the page
    setTimeout(() => {
      this.attemptPageReload();
    }, 2000);
  }

  /**
   * Start page break detection
   */
  private startPageBreakDetection(): void {
    if (typeof MutationObserver === 'undefined' || !document.body) {
      return;
    }

    this.pageBreakObserver = new MutationObserver(() => {
      this.checkForPageBreaks();
    });
    
    this.pageBreakObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true
    });
  }

  /**
   * Check for page breaks in layout
   */
  private checkForPageBreaks(): void {
    this.config.pageBreakDetection.selectors.forEach(selector => {
      const elements = document.querySelectorAll(selector);
      
      elements.forEach(element => {
        const rect = element.getBoundingClientRect();
        
        // Check for elements that are too short (potential page breaks)
        if (rect.height < this.config.pageBreakDetection.minHeight) {
          this.handlePageBreak(element);
        }
      });
    });
  }

  /**
   * Handle page break in element (diagnostic only, no destructive CSS overrides)
   */
  private handlePageBreak(element: Element): void {
    this.reportAutoCorrect({
      type: 'page-break-fix',
      element,
      description: 'Detected collapsed or short container element',
      timestamp: Date.now(),
      success: false,
      metadata: {
        selector: element.tagName.toLowerCase(),
        height: element.getBoundingClientRect().height
      }
    });
  }

  /**
   * Start visual healing monitoring
   */
  private startVisualHealing(): void {
    if (typeof ResizeObserver === 'undefined') {
      return;
    }

    this.visualHealingObserver = new ResizeObserver((entries) => {
      entries.forEach(entry => {
        this.checkForVisualIssues(entry.target);
      });
    });
    
    // Observe configured page-break selectors instead of every DOM element
    this.config.pageBreakDetection.selectors.forEach(selector => {
      document.querySelectorAll(selector).forEach(element => {
        this.visualHealingObserver?.observe(element);
      });
    });
  }

  /**
   * Check for visual issues in element (non-destructive diagnostics)
   */
  private checkForVisualIssues(element: Element): void {
    const rect = element.getBoundingClientRect();
    
    if (rect.width === 0 && rect.height === 0 && element.children.length > 0) {
      this.reportAutoCorrect({
        type: 'layout-heal',
        element,
        description: 'Detected zero-sized container with children',
        timestamp: Date.now(),
        success: false
      });
    }
    
    if (rect.width > window.innerWidth) {
      this.reportAutoCorrect({
        type: 'layout-heal',
        element,
        description: 'Detected horizontal overflow beyond viewport',
        timestamp: Date.now(),
        success: false,
        metadata: { width: rect.width, viewportWidth: window.innerWidth }
      });
    }
  }

  /**
   * Restore from content history
   */
  private restoreFromHistory(): void {
    if (this.contentHistory.length > 0) {
      const lastContent = this.contentHistory.pop();
      if (lastContent) {
        document.body.innerHTML = lastContent;
        
        this.reportAutoCorrect({
          type: 'content-restore',
          description: 'Restored content from history',
          timestamp: Date.now(),
          success: true
        });
      }
    }
  }

  /**
   * Attempt page reload (cooldown-guarded against infinite reload loops)
   */
  private attemptPageReload(): void {
    if (!this.config.autoReload) {
      this.reportAutoCorrect({
        type: 'white-page-fix',
        description: 'White page detected (autoReload disabled)',
        timestamp: Date.now(),
        success: false
      });
      return;
    }

    if (typeof window === 'undefined') return;

    try {
      const key = 'guardian-autocorrect-reload-ts';
      const lastReload = Number(window.sessionStorage.getItem(key) || '0');
      const now = Date.now();
      if (now - lastReload < 30000) {
        return;
      }
      window.sessionStorage.setItem(key, String(now));
    } catch {
      // Ignore storage errors
    }

    window.location.reload();
  }

  /**
   * Inject fallback content for empty page
   */
  private injectFallbackContent(): void {
    const fallbackHTML = `
      <div style="
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        height: 100vh;
        font-family: system-ui, sans-serif;
        background: #f8f9fa;
      ">
        <h1 style="color: #333; margin-bottom: 20px;">Page Loading...</h1>
        <p style="color: #666; margin-bottom: 30px;">We're working to restore your page.</p>
        <button onclick="window.location.reload()" style="
          padding: 10px 20px;
          background: #007bff;
          color: white;
          border: none;
          border-radius: 4px;
          cursor: pointer;
        ">Reload Page</button>
      </div>
    `;
    
    document.body.innerHTML = fallbackHTML;
  }

  /**
   * Report auto-correction action
   */
  private reportAutoCorrect(action: AutoCorrectAction): void {
    this.config.onAutoCorrect?.(action);
  }

  /**
   * Run an on-demand white page diagnostic check.
   */
  runWhitePageCheck(): void {
    this.checkForWhitePage();
  }

  /**
   * Run an on-demand page break diagnostic check on a specific element.
   */
  checkElementBreak(element: Element): void {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.handlePageBreak(element);
  }

  /**
   * Save content snapshot
   */
  saveContentSnapshot(): void {
    if (typeof document === 'undefined' || !document.body) {
      return;
    }
    this.lastContentSnapshot = document.body.innerHTML;
    this.contentHistory.push(this.lastContentSnapshot);
    
    // Keep only last 5 snapshots
    if (this.contentHistory.length > 5) {
      this.contentHistory.shift();
    }
  }

  /**
   * Get current configuration
   */
  getConfig(): AutoCorrectConfig {
    return this.config;
  }

  /**
   * Update configuration
   */
  updateConfig(newConfig: Partial<AutoCorrectConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }
}
