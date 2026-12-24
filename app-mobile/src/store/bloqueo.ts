// Bloqueo con biometría: la sesión sigue guardada, pero la app no enseña nada
// hasta comprobar quién la abre.
//
// Solo se persiste si está activado. Que esté bloqueada ahora mismo se decide
// en cada arranque: guardarlo dejaría pasar a quien matara la app a tiempo.
import AsyncStorage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { hayBiometria, pedirBiometria, type ResultadoBiometria } from '../utils/biometria';
import { tiempoEncendido } from '../utils/resguardo';

/** Salir un momento a leer un mensaje no debería costar un Face ID. */
export const GRACIA_MS = 60_000;

type BloqueoStore = {
  activado: boolean;
  hydrated: boolean;
  bloqueada: boolean;
  /** false hasta decidir si el arranque va bloqueado. La app espera a esto
   *  para no enseñar un destello de los datos antes de taparlos. */
  listo: boolean;
  fuera: boolean;
  /** Cuándo salió, en tiempo de `tiempoEncendido`. */
  salioEn: number | null;

  iniciar: () => void;
  activar: () => Promise<ResultadoBiometria>;
  desactivar: () => Promise<ResultadoBiometria>;
  desbloquear: () => Promise<ResultadoBiometria>;
  alSalir: () => void;
  alVolver: () => void;
  /** Apaga la preferencia sin quitar la pantalla: al cerrar sesión desde el
   *  bloqueo, quitarla antes de navegar enseñaría los datos por un instante. */
  olvidar: () => void;
  quitarPantalla: () => void;
};

export const useBloqueo = create<BloqueoStore>()(
  persist(
    (set, get) => ({
      activado: false,
      hydrated: false,
      bloqueada: false,
      listo: false,
      fuera: false,
      salioEn: null,

      // No mira si hay sesión: sin conexión no se puede confirmar, y los datos
      // siguen en el teléfono. Cerrar sesión ya apaga la preferencia.
      iniciar: () => {
        if (get().listo) return;
        set({ listo: true, bloqueada: get().activado });
      },

      activar: async () => {
        if (!(await hayBiometria())) return 'sin-configurar';
        // Sin el código como respaldo: lo que se confirma acá es que la
        // biometría funciona, no que el usuario sabe el código.
        const r = await pedirBiometria('Confirma para activar el bloqueo', {
          soloBiometria: true,
        });
        if (r === 'ok') set({ activado: true });
        return r;
      },

      desactivar: async () => {
        const r = await pedirBiometria('Confirma para quitar el bloqueo');
        if (r === 'ok') set({ activado: false });
        return r;
      },

      desbloquear: async () => {
        const r = await pedirBiometria('Desbloquea Ruédalo');
        if (r === 'ok') set({ bloqueada: false, fuera: false, salioEn: null });
        return r;
      },

      alSalir: () => set({ fuera: true, salioEn: tiempoEncendido() }),

      // Con el reloj del sistema bastaría atrasar la hora para saltárselo. Si
      // no hay con qué medir, se bloquea.
      alVolver: () => {
        const { activado, bloqueada, fuera, salioEn } = get();
        if (!fuera) return;
        const ahora = tiempoEncendido();
        const vencido =
          ahora === null || salioEn === null || ahora - salioEn > GRACIA_MS;
        set({
          fuera: false,
          salioEn: null,
          bloqueada: bloqueada || (activado && vencido),
        });
      },

      olvidar: () => set({ activado: false }),
      quitarPantalla: () => set({ bloqueada: false }),
    }),
    {
      name: 'ruedalo:bloqueo',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (s) => ({ activado: s.activado }),
      onRehydrateStorage: () => () => useBloqueo.setState({ hydrated: true }),
    },
  ),
);
