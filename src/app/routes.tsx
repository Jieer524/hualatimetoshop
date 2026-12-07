import { Navigate, Route, Routes } from 'react-router';
import HouseholdPage from '../features/household/HouseholdPage';
import HistoryPage from '../features/purchases/HistoryPage';
import ItemsPage from '../features/items/ItemsPage';
import SettingsPage from '../features/settings/SettingsPage';
import TransferPage from '../features/data-transfer/TransferPage';
import type { CreatePurchaseInput, HouseholdSnapshot, PurchaseInput } from '../contracts/api';
import type { CsvImportRow, HouseholdBackup } from '../contracts/backup';

interface AppRoutesProps {
  householdName: string;
  onSelectHousehold: (name: string) => Promise<boolean>;
  snapshot: HouseholdSnapshot | null;
  loading: boolean;
  apiError: boolean;
  onCreatePurchase: (input: CreatePurchaseInput) => Promise<void>;
  onUpdatePurchase: (purchaseId: string, input: PurchaseInput) => Promise<void>;
  onDeletePurchase: (purchaseId: string) => Promise<void>;
  onSetItemAlert: (itemId: string, alertsEnabled: boolean) => Promise<void>;
  onImportBackup: (backup: HouseholdBackup, includeLikely: boolean) => Promise<void>;
  onImportCsv: (rows: CsvImportRow[], includeLikely: boolean) => Promise<void>;
}

export default function AppRoutes({ householdName, onSelectHousehold, snapshot, loading, apiError, onCreatePurchase, onUpdatePurchase, onDeletePurchase, onSetItemAlert, onImportBackup, onImportCsv }: AppRoutesProps) {
  return (
    <Routes>
      <Route path="/" element={<HouseholdPage householdName={householdName} onSelectHousehold={onSelectHousehold} />} />
      <Route path="/history" element={<HistoryPage householdName={householdName} snapshot={snapshot} loading={loading} apiError={apiError} onCreatePurchase={onCreatePurchase} onUpdatePurchase={onUpdatePurchase} onDeletePurchase={onDeletePurchase} />} />
      <Route path="/items" element={<ItemsPage householdName={householdName} snapshot={snapshot} loading={loading} apiError={apiError} onSetItemAlert={onSetItemAlert} />} />
      <Route path="/settings" element={<SettingsPage householdName={householdName} />} />
      <Route path="/transfer" element={<TransferPage householdName={householdName} snapshot={snapshot} onImportBackup={onImportBackup} onImportCsv={onImportCsv} />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
