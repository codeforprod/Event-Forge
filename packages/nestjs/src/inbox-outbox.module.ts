import { DynamicModule, Module, Provider, Type } from '@nestjs/common';
import {
  OutboxService,
  InboxService,
  InboxRecoveryService,
  IOutboxRepository,
  IInboxRepository,
  IMessagePublisher,
} from '@prodforcode/event-forge-core';

import { EventForgeLifecycleService } from './eventforge-lifecycle.service';
import {
  INBOX_OUTBOX_OPTIONS,
  OUTBOX_REPOSITORY,
  INBOX_REPOSITORY,
  MESSAGE_PUBLISHER,
  OUTBOX_SERVICE,
  INBOX_SERVICE,
  INBOX_RECOVERY_SERVICE,
} from './inbox-outbox.constants';
import {
  InboxOutboxModuleOptions,
  InboxOutboxModuleAsyncOptions,
  InboxOutboxModuleOptionsFactory,
} from './inbox-outbox.interfaces';

/**
 * NestJS Module for Inbox-Outbox Pattern
 * Provides dependency injection for repositories and services
 */
@Module({})
export class InboxOutboxModule {
  /**
   * Register module with synchronous configuration
   */
  static forRoot(options: InboxOutboxModuleOptions): DynamicModule {
    const providers = this.createProviders(options);
    const exports: Array<string | symbol | Type> = [
      OUTBOX_SERVICE,
      INBOX_SERVICE,
      OUTBOX_REPOSITORY,
      INBOX_REPOSITORY,
      INBOX_RECOVERY_SERVICE,
    ];

    // Conditionally add lifecycle service if autoStart is enabled (default: true)
    if (options.lifecycle?.autoStart !== false && options.outbox) {
      providers.push(EventForgeLifecycleService);
      exports.push(EventForgeLifecycleService);
    }

    return {
      module: InboxOutboxModule,
      providers,
      exports,
      global: true,
    };
  }

  /**
   * Register module with asynchronous configuration
   */
  static forRootAsync(options: InboxOutboxModuleAsyncOptions): DynamicModule {
    const asyncProviders = this.createAsyncProviders(options);
    const dynamicProviders = this.createDynamicProviders();
    const lifecycleProvider = this.createLifecycleProvider();

    return {
      module: InboxOutboxModule,
      imports: options.imports || [],
      providers: [
        ...asyncProviders,
        ...dynamicProviders,
        lifecycleProvider,
      ],
      exports: [
        OUTBOX_SERVICE,
        INBOX_SERVICE,
        OUTBOX_REPOSITORY,
        INBOX_REPOSITORY,
        INBOX_RECOVERY_SERVICE,
        EventForgeLifecycleService,
      ],
      global: true,
    };
  }

  /**
   * Create providers for synchronous configuration
   */
  private static createProviders(options: InboxOutboxModuleOptions): Provider[] {
    const providers: Provider[] = [];

    // Options provider
    providers.push({
      provide: INBOX_OUTBOX_OPTIONS,
      useValue: options,
    });

    // Outbox repository provider
    if (options.outbox?.repository) {
      if (this.isType(options.outbox.repository)) {
        providers.push({
          provide: OUTBOX_REPOSITORY,
          useClass: options.outbox.repository,
        });
      } else {
        providers.push({
          provide: OUTBOX_REPOSITORY,
          useValue: options.outbox.repository,
        });
      }
    }

    // Inbox repository provider
    if (options.inbox?.repository) {
      if (this.isType(options.inbox.repository)) {
        providers.push({
          provide: INBOX_REPOSITORY,
          useClass: options.inbox.repository,
        });
      } else {
        providers.push({
          provide: INBOX_REPOSITORY,
          useValue: options.inbox.repository,
        });
      }
    }

    // Message publisher provider
    if (options.publisher) {
      if (this.isType(options.publisher)) {
        providers.push({
          provide: MESSAGE_PUBLISHER,
          useClass: options.publisher,
        });
      } else {
        providers.push({
          provide: MESSAGE_PUBLISHER,
          useValue: options.publisher,
        });
      }
    }

    // Service providers
    if (options.outbox) {
      providers.push({
        provide: OUTBOX_SERVICE,
        useFactory: (
          repository: IOutboxRepository,
          publisher: IMessagePublisher,
          opts: InboxOutboxModuleOptions,
        ) => {
          return new OutboxService(repository, publisher, opts.outbox?.config);
        },
        inject: [OUTBOX_REPOSITORY, MESSAGE_PUBLISHER, INBOX_OUTBOX_OPTIONS],
      });
    }

    if (options.inbox) {
      providers.push({
        provide: INBOX_SERVICE,
        useFactory: (repository: IInboxRepository, opts: InboxOutboxModuleOptions) => {
          return new InboxService(repository, opts.inbox?.config);
        },
        inject: [INBOX_REPOSITORY, INBOX_OUTBOX_OPTIONS],
      });

      // InboxRecoveryService — conditionally created based on recovery config
      // Use optional injection for MESSAGE_PUBLISHER to support inbox-only configurations
      const recoveryInject: any[] = [INBOX_REPOSITORY, INBOX_OUTBOX_OPTIONS];
      if (options.publisher) {
        recoveryInject.splice(1, 0, MESSAGE_PUBLISHER);
      }
      providers.push({
        provide: INBOX_RECOVERY_SERVICE,
        useFactory: (
          repository: IInboxRepository,
          ...rest: unknown[]
        ) => {
          const publisher = options.publisher ? (rest[0] as IMessagePublisher | null) : null;
          const opts = (options.publisher ? rest[1] : rest[0]) as InboxOutboxModuleOptions;
          const recoveryConfig = opts.inbox?.config?.recovery;
          if (recoveryConfig?.enabled === false) return null;
          return new InboxRecoveryService(repository, publisher, opts.inbox?.config);
        },
        inject: recoveryInject,
      });
    }

    return providers;
  }

  /**
   * Create async providers for async configuration
   */
  private static createAsyncProviders(options: InboxOutboxModuleAsyncOptions): Provider[] {
    if (options.useExisting || options.useFactory) {
      return [this.createAsyncOptionsProvider(options)];
    }

    if (options.useClass) {
      return [
        this.createAsyncOptionsProvider(options),
        {
          provide: options.useClass,
          useClass: options.useClass,
        },
      ];
    }

    return [];
  }

  /**
   * Create async options provider
   */
  private static createAsyncOptionsProvider(
    options: InboxOutboxModuleAsyncOptions,
  ): Provider {
    if (options.useFactory) {
      return {
        provide: INBOX_OUTBOX_OPTIONS,
        useFactory: options.useFactory,
        inject: options.inject || [],
      };
    }

    if (options.useExisting) {
      return {
        provide: INBOX_OUTBOX_OPTIONS,
        useFactory: async (optionsFactory: InboxOutboxModuleOptionsFactory) =>
          optionsFactory.createInboxOutboxOptions(),
        inject: [options.useExisting],
      };
    }

    if (options.useClass) {
      return {
        provide: INBOX_OUTBOX_OPTIONS,
        useFactory: async (optionsFactory: InboxOutboxModuleOptionsFactory) =>
          optionsFactory.createInboxOutboxOptions(),
        inject: [options.useClass],
      };
    }

    throw new Error('Invalid async configuration');
  }

  /**
   * Create dynamic providers that depend on async options
   */
  private static createDynamicProviders(): Provider[] {
    return [
      {
        provide: OUTBOX_REPOSITORY,
        useFactory: (options: InboxOutboxModuleOptions): IOutboxRepository | null => {
          if (!options.outbox?.repository) {
            return null;
          }

          if (this.isType(options.outbox.repository)) {
            const RepositoryClass = options.outbox.repository;
            return new RepositoryClass();
          }

          return options.outbox.repository;
        },
        inject: [INBOX_OUTBOX_OPTIONS],
      },
      {
        provide: INBOX_REPOSITORY,
        useFactory: (options: InboxOutboxModuleOptions): IInboxRepository | null => {
          if (!options.inbox?.repository) {
            return null;
          }

          if (this.isType(options.inbox.repository)) {
            const RepositoryClass = options.inbox.repository;
            return new RepositoryClass();
          }

          return options.inbox.repository;
        },
        inject: [INBOX_OUTBOX_OPTIONS],
      },
      {
        provide: MESSAGE_PUBLISHER,
        useFactory: (options: InboxOutboxModuleOptions): IMessagePublisher | null => {
          if (!options.publisher) {
            return null;
          }

          if (this.isType(options.publisher)) {
            const PublisherClass = options.publisher;
            return new PublisherClass();
          }

          return options.publisher;
        },
        inject: [INBOX_OUTBOX_OPTIONS],
      },
      {
        provide: OUTBOX_SERVICE,
        useFactory: (
          repository: IOutboxRepository,
          publisher: IMessagePublisher,
          options: InboxOutboxModuleOptions,
        ): OutboxService | null => {
          if (!repository || !publisher) {
            return null;
          }
          return new OutboxService(repository, publisher, options.outbox?.config);
        },
        inject: [OUTBOX_REPOSITORY, MESSAGE_PUBLISHER, INBOX_OUTBOX_OPTIONS],
      },
      {
        provide: INBOX_SERVICE,
        useFactory: (repository: IInboxRepository, options: InboxOutboxModuleOptions): InboxService | null => {
          if (!repository) {
            return null;
          }
          return new InboxService(repository, options.inbox?.config);
        },
        inject: [INBOX_REPOSITORY, INBOX_OUTBOX_OPTIONS],
      },
      {
        provide: INBOX_RECOVERY_SERVICE,
        useFactory: (
          repository: IInboxRepository,
          publisher: IMessagePublisher | null,
          options: InboxOutboxModuleOptions,
        ): InboxRecoveryService | null => {
          if (!repository) return null;
          const recoveryConfig = options.inbox?.config?.recovery;
          if (recoveryConfig?.enabled === false) return null;
          return new InboxRecoveryService(repository, publisher ?? null, options.inbox?.config);
        },
        inject: [INBOX_REPOSITORY, MESSAGE_PUBLISHER, INBOX_OUTBOX_OPTIONS],
      },
    ];
  }

  /**
   * Check if value is a Type (constructor function)
   */
  private static isType<T>(value: unknown): value is Type<T> {
    return typeof value === 'function';
  }

  /**
   * Create lifecycle provider conditionally based on options
   */
  private static createLifecycleProvider(): Provider {
    return {
      provide: EventForgeLifecycleService,
      useFactory: (
        outboxService: OutboxService | null,
        inboxRecoveryService: InboxRecoveryService | null,
        inboxService: InboxService | null,
        options: InboxOutboxModuleOptions,
      ): EventForgeLifecycleService | null => {
        // Only provide lifecycle service if:
        // 1. Outbox service exists
        // 2. autoStart is not explicitly disabled (default: true)
        if (!outboxService || options.lifecycle?.autoStart === false) {
          return null;
        }
        return new EventForgeLifecycleService(outboxService, inboxRecoveryService, inboxService);
      },
      inject: [OUTBOX_SERVICE, INBOX_RECOVERY_SERVICE, INBOX_SERVICE, INBOX_OUTBOX_OPTIONS],
    };
  }
}
