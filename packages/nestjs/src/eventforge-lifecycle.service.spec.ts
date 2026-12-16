import { Test, TestingModule } from '@nestjs/testing';
import { EventForgeLifecycleService } from './eventforge-lifecycle.service';
import { InboxService, OutboxService } from '@prodforcode/event-forge-core';
import { INBOX_SERVICE, OUTBOX_SERVICE } from './inbox-outbox.constants';

describe('EventForgeLifecycleService', () => {
  let service: EventForgeLifecycleService;
  let mockOutboxService: jest.Mocked<OutboxService>;
  let mockInboxService: jest.Mocked<InboxService>;

  beforeEach(async () => {
    // Create mock OutboxService
    mockOutboxService = {
      startPolling: jest.fn(),
      stopPolling: jest.fn(),
    } as unknown as jest.Mocked<OutboxService>;
    mockInboxService = {
      startCleanup: jest.fn(),
      stopCleanup: jest.fn(),
    } as unknown as jest.Mocked<InboxService>;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventForgeLifecycleService,
        {
          provide: OUTBOX_SERVICE,
          useValue: mockOutboxService,
        },
        {
          provide: INBOX_SERVICE,
          useValue: mockInboxService,
        },
      ],
    }).compile();

    service = module.get<EventForgeLifecycleService>(EventForgeLifecycleService);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('onApplicationBootstrap', () => {
    it('should start outbox polling', () => {
      service.onApplicationBootstrap();

      expect(mockOutboxService.startPolling).toHaveBeenCalledTimes(1);
    });

    it('should call startPolling without arguments', () => {
      service.onApplicationBootstrap();

      expect(mockOutboxService.startPolling).toHaveBeenCalledWith();
    });

    it('should start inbox cleanup', () => {
      service.onApplicationBootstrap();

      expect(mockInboxService.startCleanup).toHaveBeenCalledTimes(1);
    });

    it('should start outbox polling and inbox cleanup in order', () => {
      const calls: string[] = [];
      mockOutboxService.startPolling.mockImplementation(() => calls.push('outbox'));
      mockInboxService.startCleanup.mockImplementation(() => calls.push('inbox-cleanup'));

      service.onApplicationBootstrap();

      expect(calls).toEqual(['outbox', 'inbox-cleanup']);
    });
  });

  describe('onApplicationShutdown', () => {
    it('should stop outbox polling', () => {
      service.onApplicationShutdown();

      expect(mockOutboxService.stopPolling).toHaveBeenCalledTimes(1);
    });

    it('should stop inbox cleanup', () => {
      service.onApplicationShutdown();

      expect(mockInboxService.stopCleanup).toHaveBeenCalledTimes(1);
    });

    it('should call stopPolling without arguments', () => {
      service.onApplicationShutdown();

      expect(mockOutboxService.stopPolling).toHaveBeenCalledWith();
    });

    it('should gracefully handle shutdown after bootstrap', () => {
      service.onApplicationBootstrap();
      service.onApplicationShutdown();

      expect(mockOutboxService.startPolling).toHaveBeenCalledTimes(1);
      expect(mockOutboxService.stopPolling).toHaveBeenCalledTimes(1);
    });
  });

  describe('lifecycle integration', () => {
    it('should start and stop polling in correct order', () => {
      const calls: string[] = [];

      mockOutboxService.startPolling.mockImplementation(() => {
        calls.push('start');
      });

      mockOutboxService.stopPolling.mockImplementation(() => {
        calls.push('stop');
      });

      service.onApplicationBootstrap();
      service.onApplicationShutdown();

      expect(calls).toEqual(['start', 'stop']);
    });

    it('should allow multiple shutdown calls without errors', () => {
      service.onApplicationBootstrap();
      service.onApplicationShutdown();
      service.onApplicationShutdown();

      expect(mockOutboxService.stopPolling).toHaveBeenCalledTimes(2);
    });
  });

  describe('without inbox service', () => {
    it('should still bootstrap and shutdown when INBOX_SERVICE is not provided', async () => {
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          EventForgeLifecycleService,
          {
            provide: OUTBOX_SERVICE,
            useValue: mockOutboxService,
          },
        ],
      }).compile();
      const lifecycle = module.get<EventForgeLifecycleService>(EventForgeLifecycleService);

      expect(() => lifecycle.onApplicationBootstrap()).not.toThrow();
      await expect(lifecycle.onApplicationShutdown()).resolves.toBeUndefined();
      expect(mockOutboxService.startPolling).toHaveBeenCalled();
      expect(mockOutboxService.stopPolling).toHaveBeenCalled();
    });
  });
});
