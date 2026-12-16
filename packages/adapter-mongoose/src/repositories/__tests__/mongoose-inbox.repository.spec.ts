import { InboxMessageStatus } from '@prodforcode/event-forge-core';
import { Model } from 'mongoose';

import { InboxMessageDocument } from '../../schemas/inbox-message.schema';
import { MongooseInboxRepository } from '../mongoose-inbox.repository';

describe('MongooseInboxRepository.deleteOlderThan', () => {
  const cutoff = new Date('2026-01-01T00:00:00.000Z');

  function createModelMock(batches: Array<Array<{ _id: string }>>) {
    let call = 0;
    const deleteMany = jest.fn().mockResolvedValue({ deletedCount: 0 });
    const find = jest.fn().mockImplementation(() => {
      const current = batches[call] ?? [];
      call += 1;
      return {
        select: jest.fn().mockReturnThis(),
        sort: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue(current),
      };
    });
    return {
      model: { find, deleteMany } as unknown as Model<InboxMessageDocument>,
      find,
      deleteMany,
    };
  }

  it('deletes only processed messages older than the cutoff in bounded batches', async () => {
    const { model, find, deleteMany } = createModelMock([
      [{ _id: 'a' }, { _id: 'b' }],
      [{ _id: 'c' }],
    ]);
    deleteMany
      .mockResolvedValueOnce({ deletedCount: 2 })
      .mockResolvedValueOnce({ deletedCount: 1 });

    const repository = new MongooseInboxRepository(model);
    const onBatch = jest.fn();

    const deleted = await repository.deleteOlderThan(cutoff, { batchSize: 2, onBatch });

    expect(deleted).toBe(3);
    expect(find).toHaveBeenCalledTimes(2);
    expect(find).toHaveBeenNthCalledWith(1, {
      status: InboxMessageStatus.PROCESSED,
      createdAt: { $lt: cutoff },
    });
    expect(find.mock.results[0].value.limit).toHaveBeenCalledWith(2);
    expect(deleteMany).toHaveBeenNthCalledWith(1, {
      _id: { $in: ['a', 'b'] },
      status: InboxMessageStatus.PROCESSED,
      createdAt: { $lt: cutoff },
    });
    expect(deleteMany).toHaveBeenNthCalledWith(2, {
      _id: { $in: ['c'] },
      status: InboxMessageStatus.PROCESSED,
      createdAt: { $lt: cutoff },
    });
    expect(onBatch).toHaveBeenNthCalledWith(1, 2, 2);
    expect(onBatch).toHaveBeenNthCalledWith(2, 1, 3);
  });

  it('returns 0 when no matching messages exist', async () => {
    const { model, deleteMany } = createModelMock([[]]);
    const repository = new MongooseInboxRepository(model);

    await expect(repository.deleteOlderThan(cutoff, { batchSize: 10 })).resolves.toBe(0);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('is idempotent on repeated cleanup runs', async () => {
    const { model, deleteMany } = createModelMock([[{ _id: 'a' }], []]);
    deleteMany.mockResolvedValueOnce({ deletedCount: 1 });
    const repository = new MongooseInboxRepository(model);

    await expect(repository.deleteOlderThan(cutoff, { batchSize: 10 })).resolves.toBe(1);
    await expect(repository.deleteOlderThan(cutoff, { batchSize: 10 })).resolves.toBe(0);
  });
});
