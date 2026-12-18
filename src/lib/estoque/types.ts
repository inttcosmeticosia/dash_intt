export type ItemKind = 'acabado' | 'insumo';

export interface StockItem {
  id: string;
  code: string;
  erpCode: string;
  description: string;
  kind: ItemKind;
  group: string;
  unit: string;
  stock: number;
  physical: number;
  reserved: number;
  incoming: number;
  monthlyAverage: number | null;
  leadTimeDays: number | null;
  minimumStock: number | null;
  source: string;
  referenceDate?: string;
  sourceRow?: string | number | null;
  parameterSource?: string;
  /** Item que terá seu saldo consumido até sair de linha. */
  noReplenishment?: boolean;
  origin?: 'nacional' | 'importado';
  salesByMonth?: Record<string, number>;
}

export interface KitComponent {
  code: string;
  erpCode: string;
  description: string;
  quantity: number;
  sourceRow?: number | null;
}

export interface StockKit {
  id: string;
  description: string;
  productCode?: string;
  productId: string | null;
  linkSource: string | null;
  components: KitComponent[];
}

export interface StockSource {
  name: string;
  kind: string;
  importedAt: string;
  referenceDate: string;
  rows: number;
}

export type StockParametersWithoutBalance = Pick<
  StockItem, 'code' | 'erpCode' | 'description' | 'leadTimeDays' | 'minimumStock'
> & { parameterSource: string };

export interface StockPurchase {
  id: string;
  itemId: string;
  supplier: string;
  quantity: number;
  expectedDate: string | null;
}

export interface StockCarton {
  productId: string;
  itemId: string;
  unitsPerBox: number;
}

export interface StockData {
  schemaVersion: 1;
  referenceDate: string;
  updatedAt: string;
  items: StockItem[];
  kits: StockKit[];
  settings: { safetyDays: number; targetDays: number; considerIncoming: boolean; salesMonths?: number };
  sources: StockSource[];
  parametersWithoutBalance?: StockParametersWithoutBalance[];
  salesReferenceDate?: string;
  purchases?: StockPurchase[];
  cartons?: StockCarton[];
  /** Correções de origem, para atualizar somente composições antigas que continuam idênticas à carga anterior. */
  initialKitCorrections?: { kitId: string; before: KitComponent[] }[];
}

export type StockStatus = 'critico' | 'repor' | 'saudavel' | 'excesso' | 'sem_consumo' | 'pendente' | 'sem_reposicao';

export interface StockAnalysis {
  item: StockItem;
  monthlyDemand: number | null;
  demandPartial: boolean;
  consumers: { productId: string; quantity: number; monthlyDemand: number | null; averageSales: number | null; source: 'kit' | 'caixa'; linkSource: string | null }[];
  coverageDays: number | null;
  reorderPoint: number | null;
  targetStock: number | null;
  suggestedQuantity: number | null;
  orderDate: string | null;
  status: StockStatus;
  reason: string;
  pending: string[];
}

export interface KitAnalysis {
  kit: StockKit;
  leaves: { itemId: string; quantity: number }[];
  issues: string[];
  capacity: number | null;
}

export interface ImportPreview {
  name: string;
  items: StockItem[];
  kits: StockKit[];
  warnings: string[];
  errors: string[];
  mode: string;
  purchases?: StockPurchase[];
  cartons?: StockCarton[];
}
