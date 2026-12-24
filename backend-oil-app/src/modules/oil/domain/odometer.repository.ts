export const ODOMETER_REPOSITORY = Symbol('ODOMETER_REPOSITORY');

export type ReadingSource = 'OIL_CHANGE' | 'MANUAL';

export type OdometerRecord = {
  id: string;
  vehicleId: string;
  km: number;
  readAt: Date;
  source: ReadingSource;
};

export type NewOdometerReading = Omit<OdometerRecord, 'id'>;

/** Lo que un cambio de aceite aporta al odómetro. */
export type OilChangeReading = Pick<OdometerRecord, 'km' | 'readAt'>;

export interface OdometerRepository {
  findLatest(vehicleId: string): Promise<OdometerRecord | null>;
  create(data: NewOdometerReading): Promise<OdometerRecord>;
  /**
   * Corrige —o borra, con `null`— la lectura que escribió un cambio de aceite.
   *
   * La lectura no guarda de qué cambio salió: se reconoce por su km y su
   * fecha, que se copiaron de él al registrarlo. Toca una sola fila aunque dos
   * cambios coincidan en todo, y nunca una MANUAL. Si no hay ninguna, no hace
   * nada.
   */
  syncFromChange(
    vehicleId: string,
    antes: OilChangeReading,
    despues: OilChangeReading | null,
  ): Promise<void>;
}
