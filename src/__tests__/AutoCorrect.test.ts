import { AutoCorrect } from '../AutoCorrect';

describe('AutoCorrect', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (global.MutationObserver as jest.Mock).mockClear();
    (global.ResizeObserver as jest.Mock).mockClear();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('disconnects MutationObserver and ResizeObserver on stop()', () => {
    const autoCorrect = new AutoCorrect({
      enabled: true,
      whitePageDetection: { enabled: true, threshold: 0.3, checkInterval: 5000 },
      pageBreakDetection: { enabled: true, selectors: ['main'], minHeight: 100 },
      visualHealing: { enabled: true, strategies: ['inject-fallback'] },
    });

    autoCorrect.start();

    const mutationInstance = (global.MutationObserver as jest.Mock).mock.results[0].value;
    const resizeInstance = (global.ResizeObserver as jest.Mock).mock.results[0].value;

    autoCorrect.stop();

    expect(mutationInstance.disconnect).toHaveBeenCalledTimes(1);
    expect(resizeInstance.disconnect).toHaveBeenCalledTimes(1);
  });

  it('reports diagnostic without reloading when autoReload is not enabled', () => {
    const onAutoCorrect = jest.fn();
    const autoCorrect = new AutoCorrect({
      enabled: true,
      whitePageDetection: { enabled: true, threshold: 0.3, checkInterval: 1000 },
      pageBreakDetection: { enabled: false, selectors: [], minHeight: 100 },
      visualHealing: { enabled: false, strategies: [] },
      onAutoCorrect,
    });

    autoCorrect.start();
    jest.advanceTimersByTime(1000);
    autoCorrect.stop();

    expect(onAutoCorrect).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'white-page-fix',
        success: false,
      })
    );
  });

  it('supports on-demand runWhitePageCheck, checkElementBreak, and saveContentSnapshot', () => {
    const onAutoCorrect = jest.fn();
    const autoCorrect = new AutoCorrect({
      enabled: true,
      whitePageDetection: { enabled: true, threshold: 0.3, checkInterval: 5000 },
      pageBreakDetection: { enabled: true, selectors: ['main'], minHeight: 100 },
      visualHealing: { enabled: false, strategies: [] },
      onAutoCorrect,
    });

    autoCorrect.saveContentSnapshot();
    autoCorrect.runWhitePageCheck();

    const div = document.createElement('div');
    autoCorrect.checkElementBreak(div);

    expect(onAutoCorrect).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'white-page-fix' })
    );
    expect(onAutoCorrect).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'page-break-fix', element: div })
    );
  });
});
