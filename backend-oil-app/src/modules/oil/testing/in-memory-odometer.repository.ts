import type {
  NewOdometerReading,
  OdometerRecord,
  OdometerRepository,
  OilChangeReading,
} from '../domain/odometer.repository';

export class InMemoryOdometerRepository implements OdometerRepository {
  private readonly rows = new Map<string, OdometerRecord>();
  private seq = 0;

  findLatest(vehicleId: string): Promise<OdometerRecord | null> {
    // Por readAt descendente, igual que Prisma: la base de la proyección es la
    // lectura más reciente, no la última insertada.
    return Promise.resolve(
      [...this.rows.values()]
        .filter((r) => r.vehicleId === vehicleId)
        .sort((a, b) => b.readAt.getTime() - a.readAt.getTime())[0] ?? null,
    );
  }

  create(data: NewOdometerReading): Promise<OdometerRecord> {
    const row: OdometerRecord = { ...data, id: `od${++this.seq}` };
    this.rows.set(row.id, row);
    return Promise.resolve(row);
  }

  syncFromChange(
    vehicleId: string,
    antes: OilChangeReading,
    despues: OilChangeReading | null,
  ): Promise<void> {
    const row = [...this.rows.values()].find(
      (r) =>
        r.vehicleId === vehicleId &&
        r.source === 'OIL_CHANGE' &&
        r.km === antes.km &&
        r.readAt.getTime() === antes.readAt.getTime(),
    );
    if (row && despues) this.rows.set(row.id, { ...row, ...despues });
    else if (row) this.rows.delete(row.id);
    return Promise.resolve();
  }
}
