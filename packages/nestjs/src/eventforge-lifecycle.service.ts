import { Injectable, Inject, Optional, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { OutboxService, InboxRecoveryService, InboxService } from '@prodforcode/event-forge-core';

import { OUTBOX_SERVICE, INBOX_RECOVERY_SERVICE, INBOX_SERVICE } from './inbox-outbox.constants';

/**
 * Lifecycle service that automatically manages outbox polling, inbox cleanup and inbox recovery
 * Starts polling/cleanup/recovery on application bootstrap and stops on shutdown
 */
@Injectable()
export class EventForgeLifecycleService implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(
    @Inject(OUTBOX_SERVICE) private readonly outboxService: OutboxService,
    @Optional() @Inject(INBOX_RECOVERY_SERVICE) private readonly inboxRecoveryService?: InboxRecoveryService | null,
    @Optional() @Inject(INBOX_SERVICE) private readonly inboxService?: InboxService | null,
  ) {}

  /**
   * Start outbox polling, inbox cleanup and inbox recovery when application is ready
   */
  onApplicationBootstrap(): void {
    this.outboxService.startPolling();
    if (this.inboxService) {
      this.inboxService.startCleanup();
    }
    if (this.inboxRecoveryService) {
      this.inboxRecoveryService.start();
    }
  }

  /**
   * Stop outbox polling, inbox cleanup and inbox recovery gracefully on application shutdown
   */
  async onApplicationShutdown(): Promise<void> {
    this.outboxService.stopPolling();
    if (this.inboxService) {
      this.inboxService.stopCleanup();
    }
    if (this.inboxRecoveryService) {
      await this.inboxRecoveryService.stop();
    }
  }
}
