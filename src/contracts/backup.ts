export { backupSchema, csvRowSchema, calendarDate, type HouseholdBackup, type CsvImportRow } from '../../supabase/functions/_shared/import';
import { backupSchema } from '../../supabase/functions/_shared/import';

export function parseHouseholdBackup(value: unknown) {
  return backupSchema.safeParse(value);
}
