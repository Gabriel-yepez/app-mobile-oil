import type { NavigatorScreenParams } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ApiOilChange } from '../api/controllers/vehicles.controller';

export type VehicleDraft = {
  kind: 'car' | 'moto';
  brand: string;
  model: string;
  year: number;
  plate: string;
  color: string;
  km: number;
  /** Ritmo declarado, en km/día: la base de la proyección del odómetro. */
  kmPerDay: number;
};

export type TabParamList = {
  Home: undefined;
  Vehicles: undefined;
  Menu: undefined;
};

export type RootStackParamList = {
  Onboarding: undefined;
  /** Recuperar contraseña vuelve acá con el correo puesto y un aviso. */
  Login: { email?: string; aviso?: string } | undefined;
  Signup: undefined;
  /** `email` viene del login: lo que el usuario ya había escrito. */
  ForgotPassword: { email?: string } | undefined;
  Tabs: NavigatorScreenParams<TabParamList> | undefined;
  VehicleDetail: { vehicleId: string };
  EditVehicle: { vehicleId: string };
  AddVehicleType: undefined;
  AddVehicleForm: { kind: 'car' | 'moto' };
  /** Con `cambio`, corrige ese en vez de registrar uno nuevo. */
  AddOil: { vehicleId?: string; draft?: VehicleDraft; cambio?: ApiOilChange };
  ReportOdometer: { vehicleId: string };
  History: undefined;
  Notifications: undefined;
  // Alerts y Profile eran tabs; con la barra en tres destinos viven en el
  // stack y se llega a ellos desde el Menú o desde el hero del inicio.
  Alerts: undefined;
  Profile: undefined;
  EditProfile: undefined;
  Subscription: undefined;
  CustomizeHome: undefined;
  SecuritySettings: undefined;
  DeleteAccount: undefined;
  Theme: undefined;
};

export type RootScreenProps<S extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  S
>;
