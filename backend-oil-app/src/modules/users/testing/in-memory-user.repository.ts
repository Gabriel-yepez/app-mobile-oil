// Doble de test: cumple el mismo contrato que el repositorio de Prisma, así que
// el negocio se testea entero sin levantar una base de datos.
//
// Vive en src/ y no en test/ a propósito: es código tipado que el compilador
// debe verificar contra la interfaz. Si el contrato cambia, esto rompe primero
// y el fallo sale en `tsc`, no en una ejecución de tests a medias.
import { randomUUID } from 'node:crypto';
import type { NewUser, User } from '../domain/user';
import type {
  UserProfilePatch,
  UserRepository,
} from '../domain/user.repository';

export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  findById(id: string): Promise<User | null> {
    return Promise.resolve(this.users.get(id) ?? null);
  }

  findByEmail(email: string): Promise<User | null> {
    const found = [...this.users.values()].find((u) => u.email === email);
    return Promise.resolve(found ?? null);
  }

  existsByEmail(email: string): Promise<boolean> {
    return Promise.resolve(
      [...this.users.values()].some((u) => u.email === email),
    );
  }

  existsByCedula(cedula: string): Promise<boolean> {
    return Promise.resolve(
      [...this.users.values()].some((u) => u.cedula === cedula),
    );
  }

  create(data: NewUser): Promise<User> {
    const now = new Date();
    const user: User = {
      ...data,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.users.set(user.id, user);
    return Promise.resolve(user);
  }

  update(id: string, patch: UserProfilePatch): Promise<User> {
    const actual = this.users.get(id);
    // El servicio comprueba la existencia antes de llamar, así que llegar acá
    // sin usuario es un fallo de programación, no un caso de negocio: se
    // revienta en vez de devolver null y arrastrar el problema más lejos.
    if (!actual) throw new Error(`No existe el usuario ${id}`);

    const actualizado: User = { ...actual, ...patch, updatedAt: new Date() };
    this.users.set(id, actualizado);
    return Promise.resolve(actualizado);
  }

  updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    const actual = this.users.get(id);
    if (!actual) throw new Error(`No existe el usuario ${id}`);
    this.users.set(id, { ...actual, passwordHash, updatedAt: new Date() });
    return Promise.resolve();
  }

  delete(id: string): Promise<void> {
    if (!this.users.delete(id)) throw new Error(`No existe el usuario ${id}`);
    return Promise.resolve();
  }
}
