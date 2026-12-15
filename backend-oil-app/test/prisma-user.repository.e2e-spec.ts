// Test de integración: el único que toca la base. Es el que puede demostrar
// que el mapeo a dominio y los índices únicos funcionan de verdad; los tests
// unitarios corren contra el doble en memoria y nunca verían esto.
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/infra/prisma/prisma.service';
import { PrismaUserRepository } from '../src/infra/prisma/prisma-user.repository';
import type { NewUser } from '../src/modules/users/domain/user';
import { emailE2E, limpiarUsuariosE2E } from './support/e2e-db';

const nuevo = (over: Partial<NewUser> = {}): NewUser => ({
  email: emailE2E('luis'),
  cedula: `V${Math.floor(10_000_000 + Math.random() * 89_999_999)}`,
  passwordHash: 'hash',
  fullName: 'Luis Guerrero',
  phone: '+58 414 528 9012',
  state: null,
  city: null,
  currency: 'BOTH',
  ...over,
});

describe('PrismaUserRepository (integración)', () => {
  const prisma = new PrismaService(new ConfigService());
  const repo = new PrismaUserRepository(prisma);

  afterAll(async () => {
    await limpiarUsuariosE2E(prisma);
    await prisma.$disconnect();
  });

  it('crea y recupera devolviendo el tipo de dominio', async () => {
    const data = nuevo();
    const creado = await repo.create(data);

    expect(creado.id).toBeTruthy();
    expect(creado.currency).toBe('BOTH');
    expect(creado.createdAt).toBeInstanceOf(Date);
    await expect(repo.findByEmail(data.email)).resolves.toMatchObject({
      id: creado.id,
    });
    await expect(repo.findById(creado.id)).resolves.toMatchObject({
      email: data.email,
    });
  });

  it('devuelve null cuando no existe', async () => {
    await expect(repo.findByEmail('no-existe@correo.com')).resolves.toBeNull();
    await expect(
      repo.findById('00000000-0000-0000-0000-000000000000'),
    ).resolves.toBeNull();
  });

  it('detecta correo y cédula ya usados', async () => {
    const data = nuevo();
    await repo.create(data);

    await expect(repo.existsByEmail(data.email)).resolves.toBe(true);
    await expect(repo.existsByCedula(data.cedula)).resolves.toBe(true);
    await expect(repo.existsByCedula('V00000001')).resolves.toBe(false);
  });

  // El índice único es la última línea de defensa contra dos cuentas de la
  // misma persona: si una carrera esquiva el existsBy*, la base debe rechazar.
  it('la base rechaza un correo duplicado aunque el servicio no lo atrape', async () => {
    const data = nuevo();
    await repo.create(data);

    await expect(repo.create(nuevo({ email: data.email }))).rejects.toThrow();
  });

  it('la base rechaza una cédula duplicada', async () => {
    const data = nuevo();
    await repo.create(data);

    await expect(repo.create(nuevo({ cedula: data.cedula }))).rejects.toThrow();
  });

  it('updatePasswordHash cambia el hash y nada más', async () => {
    const creado = await repo.create(nuevo());

    await repo.updatePasswordHash(creado.id, 'hash-nuevo');

    const leido = await repo.findById(creado.id);
    expect(leido?.passwordHash).toBe('hash-nuevo');
    expect(leido?.email).toBe(creado.email);
    expect(leido?.fullName).toBe(creado.fullName);
  });
  // Borrar la cuenta es un solo delete: el esquema cascadea el resto. Si un
  // día alguien quita un onDelete: Cascade, este test lo dice antes que un
  // usuario que pidió borrar sus datos y no se borraron.
  it('delete borra al usuario y en cascada sus vehículos, refresh tokens y suscripción', async () => {
    const creado = await repo.create(nuevo());
    const userId = creado.id;
    await prisma.vehicle.create({
      data: {
        userId,
        kind: 'CAR',
        brand: 'Toyota',
        model: 'Corolla',
        year: 2019,
        plate: 'AB123CD',
        color: '#111111',
        kmPerDay: 30,
      },
    });
    await prisma.refreshToken.create({
      data: {
        userId,
        tokenHash: `hash-${userId}`,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    await prisma.subscription.create({ data: { userId, plan: 'PRO' } });

    await repo.delete(userId);

    await expect(repo.findById(userId)).resolves.toBeNull();
    await expect(prisma.vehicle.count({ where: { userId } })).resolves.toBe(0);
    await expect(
      prisma.refreshToken.count({ where: { userId } }),
    ).resolves.toBe(0);
    await expect(
      prisma.subscription.count({ where: { userId } }),
    ).resolves.toBe(0);
  });
});
