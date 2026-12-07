import Database from 'better-sqlite3';
import type { Clock } from '../../shared/clock.js';
import { ConflictError, NotFoundError } from '../../shared/errors.js';
import { newId } from '../../shared/ids.js';
import type { UsersRepository } from './users.repository.js';
import type { AttemptHistoryItem, CreateUserInput, User, UserStats } from './users.schemas.js';

export type UsersService = ReturnType<typeof createUsersService>;

export function createUsersService(repo: UsersRepository, clock: Clock) {
  const getUser = (id: string): User => {
    const user = repo.findById(id);
    if (!user) throw new NotFoundError(`User ${id} not found`);
    return user;
  };

  return {
    getUser,

    create(input: CreateUserInput): User {
      const user: User = { id: newId(), ...input, createdAt: clock.now().toISOString() };
      try {
        repo.insert(user);
      } catch (err) {
        // Rely on the UNIQUE (case-insensitive) index rather than check-then-insert: race-free.
        if (err instanceof Database.SqliteError && err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
          throw new ConflictError(`A user with email ${input.email} already exists`);
        }
        throw err;
      }
      return user;
    },

    listAttempts(userId: string): AttemptHistoryItem[] {
      getUser(userId);
      return repo.listAttempts(userId);
    },

    stats(userId: string): UserStats {
      getUser(userId);
      return { userId, ...repo.stats(userId) };
    },
  };
}
