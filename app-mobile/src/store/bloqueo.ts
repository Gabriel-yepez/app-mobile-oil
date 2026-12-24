// Bloqueo con biometría: la sesión sigue guardada, pero la app no enseña nada
// hasta comprobar quién la abre.
//
// Solo se persiste si está activado. Que esté bloqueada ahora mismo se decide
// en cada arranque: guardarlo dejaría pasar a quien matara la app a tiempo.
import AsyncStorage from 'expo-sqlite/kv-store';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { hayBiometria, pedirBiometria, type ResultadoBiometria } from '../utils/biometria';

/** Salir un momento a leer un mensaje no debería costar un Face ID. */
export const GRACIA_MS = 60_000;

type BloqueoStore = {
  activado: boolean;
  hydrated: boolean;
  bloqueada: boolean;
  /** false hasta decidir si el arranque va bloqueado. La app espera a esto
   *  para no enseñar un destello de los datos antes de taparlos. */
  listo: boolean;
  salioEn: number | null;

  iniciar: (conSesion: boolean) => void;
  activar: () => Promise<ResultadoBiometria>;
  desactivar: () => Promise<ResultadoBiometria>;
  desbloquear: () => Promise<ResultadoBiometria>;
  alSalir: (ahora?: number) => void;
  alVolver: (ahora?: number) => void;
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
      salioEn: null,

      iniciar: (conSesion) => {
        if (get().listo) return;
        set({ listo: true, bloqueada: conSesion && get().activado });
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
        if (r === 'ok') set({ bloqueada: false, salioEn: null });
        return r;
      },

      alSalir: (ahora = Date.now()) => set({ salioEn: ahora }),

      alVolver: (ahora = Date.now()) => {
        const { activado, salioEn } = get();
        if (salioEn === null) return;
        const fuera = ahora - salioEn;
        // Negativo = atrasaron el reloj: se trata como vencido, o bastaría con
        // eso para saltarse el bloqueo.
        const vencido = fuera > GRACIA_MS || fuera < 0;
        set({ salioEn: null, ...(activado && vencido ? { bloqueada: true } : {}) });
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
