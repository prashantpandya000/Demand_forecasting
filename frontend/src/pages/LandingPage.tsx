import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  TrendingUp, Upload, BarChart2, Zap, ShieldCheck,
  ChevronRight, ArrowUpRight, ArrowDownRight, Activity,
  AlertTriangle, Lightbulb, CheckCircle, Package, Star,
  Sun, Moon, FileSpreadsheet, Download, Info, Table2,
  Calendar, Hash, ShoppingCart, Store, DollarSign,
  MapPin, Warehouse, Tag, Gift, Layers, RotateCcw,
  Cloud, Vote, Tv2, Thermometer, Shield,
} from 'lucide-react';
import {
  ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, BarChart, Bar, Cell,
  PieChart, Pie, Legend,
} from 'recharts';
import clsx from 'clsx';
import { useTheme } from '../hooks/useTheme';

// ─── Demo Data (pre-computed from sample FMCG dataset) ───────────────────────

const DEMO_FORECAST_ICE_CREAM = [
  { date: 'Jan 23', actual: 432, fitted: 418, forecast: null, lo80: null, hi80: null },
  { date: 'Feb 23', actual: 411, fitted: 427, forecast: null, lo80: null, hi80: null },
  { date: 'Mar 23', actual: 680, fitted: 694, forecast: null, lo80: null, hi80: null },
  { date: 'Apr 23', actual: 1120, fitted: 1089, forecast: null, lo80: null, hi80: null },
  { date: 'May 23', actual: 1580, fitted: 1542, forecast: null, lo80: null, hi80: null },
  { date: 'Jun 23', actual: 1820, fitted: 1798, forecast: null, lo80: null, hi80: null },
  { date: 'Jul 23', actual: 1740, fitted: 1712, forecast: null, lo80: null, hi80: null },
  { date: 'Aug 23', actual: 1460, fitted: 1488, forecast: null, lo80: null, hi80: null },
  { date: 'Sep 23', actual: 1020, fitted: 998, forecast: null, lo80: null, hi80: null },
  { date: 'Oct 23', actual: 640, fitted: 658, forecast: null, lo80: null, hi80: null },
  { date: 'Nov 23', actual: 480, fitted: 491, forecast: null, lo80: null, hi80: null },
  { date: 'Dec 23', actual: 520, fitted: 508, forecast: null, lo80: null, hi80: null },
  { date: 'Jan 24', actual: null, fitted: null, forecast: 440, lo80: 392, hi80: 488 },
  { date: 'Feb 24', actual: null, fitted: null, forecast: 420, lo80: 368, hi80: 472 },
  { date: 'Mar 24', actual: null, fitted: null, forecast: 710, lo80: 638, hi80: 782 },
  { date: 'Apr 24', actual: null, fitted: null, forecast: 1160, lo80: 1044, hi80: 1276 },
  { date: 'May 24', actual: null, fitted: null, forecast: 1620, lo80: 1458, hi80: 1782 },
  { date: 'Jun 24', actual: null, fitted: null, forecast: 1870, lo80: 1683, hi80: 2057 },
];

const DEMO_COLA = [
  { date: 'Jan 23', actual: 1180, fitted: 1162 },
  { date: 'Feb 23', actual: 1210, fitted: 1228 },
  { date: 'Mar 23', actual: 1580, fitted: 1555, ipl: true },
  { date: 'Apr 23', actual: 1720, fitted: 1698, ipl: true },
  { date: 'May 23', actual: 1640, fitted: 1661, ipl: true },
  { date: 'Jun 23', actual: 1390, fitted: 1412 },
  { date: 'Jul 23', actual: 1320, fitted: 1308 },
  { date: 'Aug 23', actual: 1290, fitted: 1274 },
  { date: 'Sep 23', actual: 1260, fitted: 1278 },
  { date: 'Oct 23', actual: 1240, fitted: 1252 },
  { date: 'Nov 23', actual: 1300, fitted: 1288 },
  { date: 'Dec 23', actual: 1420, fitted: 1408 },
];

const DEMO_WATER = [
  { date: 'Jan 23', actual: 1980, fitted: 1962 },
  { date: 'Feb 23', actual: 2010, fitted: 2028 },
  { date: 'Mar 23', actual: 2180, fitted: 2204 },
  { date: 'Apr 23', actual: 2580, fitted: 2542 },
  { date: 'May 23', actual: 3020, fitted: 2988 },
  { date: 'Jun 23', actual: 3240, fitted: 3218 },
  { date: 'Jul 23', actual: 3180, fitted: 3162 },
  { date: 'Aug 23', actual: 2860, fitted: 2878 },
  { date: 'Sep 23', actual: 2420, fitted: 2438 },
  { date: 'Oct 23', actual: 2100, fitted: 2082 },
  { date: 'Nov 23', actual: 2020, fitted: 2008 },
  { date: 'Dec 23', actual: 2140, fitted: 2128 },
];

const DEMO_MODEL_DIST = [
  { name: 'Prophet', value: 38, fill: '#3B82F6' },
  { name: 'XGBoost', value: 27, fill: '#8B5CF6' },
  { name: 'Holt-Winters', value: 18, fill: '#10B981' },
  { name: 'LightGBM', value: 11, fill: '#F59E0B' },
  { name: 'ARIMA', value: 6, fill: '#EF4444' },
];

const DEMO_METRICS = [
  { sku: 'ICE_CREAM_VANILLA', model: 'Prophet', rmse: 48.2, mape: '4.1%', r2: 0.96 },
  { sku: 'COLA_BEVERAGE', model: 'XGBoost', rmse: 62.8, mape: '5.3%', r2: 0.94 },
  { sku: 'MINERAL_WATER', model: 'Holt-Winters', rmse: 91.4, mape: '3.8%', r2: 0.97 },
];

const DEMO_GAPS = [
  { sku: 'ICE_CREAM_VANILLA', forecast: 1870, fulfillment: 82, risk: 'high' },
  { sku: 'COLA_BEVERAGE', forecast: 1520, fulfillment: 95, risk: 'low' },
  { sku: 'MINERAL_WATER', forecast: 3100, fulfillment: 88, risk: 'medium' },
];

const DEMO_RECOMMENDATIONS = [
  {
    icon: AlertTriangle,
    color: 'text-red-400',
    bg: 'bg-red-500/10 border-red-500/20',
    text: 'ICE_CREAM_VANILLA_500ML forecasts +34% demand in Apr–Jun 2024. Increase procurement lead by 3 weeks.',
    tag: 'Critical',
    tagColor: 'bg-red-500/20 text-red-300',
  },
  {
    icon: TrendingUp,
    color: 'text-amber-400',
    bg: 'bg-amber-500/10 border-amber-500/20',
    text: 'COLA_BEVERAGE_330ML shows IPL-week uplift of +28% (Mar–May). Plan promotional alignment.',
    tag: 'Watch',
    tagColor: 'bg-amber-500/20 text-amber-300',
  },
  {
    icon: CheckCircle,
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/10 border-emerald-500/20',
    text: 'MINERAL_WATER_1L forecast accuracy 96.2% (R²=0.97). Model stable — no retraining needed.',
    tag: 'Healthy',
    tagColor: 'bg-emerald-500/20 text-emerald-300',
  },
  {
    icon: Lightbulb,
    color: 'text-blue-400',
    bg: 'bg-blue-500/10 border-blue-500/20',
    text: 'Adding holiday & IPL event features improved MAPE by 1.8pp across all SKUs.',
    tag: 'Insight',
    tagColor: 'bg-blue-500/20 text-blue-300',
  },
];

// ─── Field Definitions ───────────────────────────────────────────────────────

interface FieldDef {
  name: string;
  aliases: string[];
  type: 'date' | 'text' | 'integer' | 'float' | 'boolean';
  description: string;
  example: string;
  notes?: string;
  icon: React.ElementType;
}

const REQUIRED_FIELDS: FieldDef[] = [
  {
    name: 'date',
    aliases: ['order_date', 'sale_date', 'transaction_date', 'week', 'period'],
    type: 'date',
    description: 'Transaction or sales date for each record.',
    example: '2023-06-15',
    notes: 'Accepts YYYY-MM-DD, DD/MM/YYYY, DD-MM-YYYY, MM/DD/YYYY. Mixed formats are auto-standardised.',
    icon: Calendar,
  },
  {
    name: 'sku_id',
    aliases: ['product_id', 'product_code', 'item_code', 'article_id', 'barcode'],
    type: 'text',
    description: 'Unique identifier for each product / SKU.',
    example: 'ICE_CREAM_VANILLA_500ML',
    notes: 'Any string or numeric code. Case is normalised automatically.',
    icon: Hash,
  },
  {
    name: 'sales_quantity',
    aliases: ['quantity', 'qty', 'units_sold', 'demand', 'offtake', 'sales_vol'],
    type: 'integer',
    description: 'Number of units sold in the time period.',
    example: '1 482',
    notes: 'Negative values are flagged. Zeros and missing values are imputed per your chosen strategy.',
    icon: ShoppingCart,
  },
  {
    name: 'sales_channel',
    aliases: ['channel', 'channel_type', 'distribution_channel', 'outlet_type'],
    type: 'text',
    description: 'Channel through which the sale occurred.',
    example: 'retail',
    notes: 'e.g. retail, online, wholesale, modern_trade. Mixed case is standardised.',
    icon: Store,
  },
];

const OPTIONAL_FIELDS: FieldDef[] = [
  {
    name: 'revenue',
    aliases: ['sales_value', 'net_sales', 'gmv', 'turnover'],
    type: 'float',
    description: 'Total revenue for the record (quantity × price). Enables price-elasticity features.',
    example: '₹18 240.00',
    icon: DollarSign,
  },
  {
    name: 'price_per_unit',
    aliases: ['mrp', 'unit_price', 'selling_price', 'asp'],
    type: 'float',
    description: 'Selling price per unit. Used for price-elasticity and revenue derivation.',
    example: '12.30',
    icon: Tag,
  },
  {
    name: 'state',
    aliases: ['region', 'zone', 'territory', 'state_name', 'geo_state'],
    type: 'text',
    description: 'State / region of the sale. Unlocks state-level holiday flags and election impact.',
    example: 'Maharashtra',
    notes: 'Used to auto-derive state election flags and regional warehouse grouping.',
    icon: MapPin,
  },
  {
    name: 'warehouse_id',
    aliases: ['depot', 'dc_id', 'distribution_center', 'dispatch_warehouse', 'storage_location'],
    type: 'text',
    description: 'Dispatch warehouse or distribution centre. City prefix is auto-decoded to region (e.g. WH-MUM-01 → West).',
    example: 'WH-MUM-01',
    notes: 'Region is derived from the ID prefix — no separate region column needed.',
    icon: Warehouse,
  },
  {
    name: 'pack_type',
    aliases: ['pack_size', 'pack_format', 'formulation', 'dosage_form', 'liquid', 'solid', 'bulk'],
    type: 'text',
    description: 'Pack type, format, or formulation. Liquid/RTD/PET and bulk/institutional formats are auto-flagged.',
    example: '500ml PET bottle',
    notes: 'liquid_pack_flag and bulk_pack_flag are auto-generated — no manual encoding needed.',
    icon: Layers,
  },
  {
    name: 'promo_flag',
    aliases: ['promotion', 'is_promo', 'discount_flag', 'on_deal', 'campaign'],
    type: 'boolean',
    description: 'Whether a promotion or discount was active. Improves uplift isolation in models.',
    example: '1',
    icon: Gift,
  },
  {
    name: 'stock_level',
    aliases: ['inventory', 'closing_stock', 'on_hand', 'available_qty'],
    type: 'float',
    description: 'Closing stock on hand. Required for demand–supply gap analysis and stockout risk.',
    example: '3 200',
    icon: RotateCcw,
  },
  {
    name: 'return_qty',
    aliases: ['returns', 'refund_qty', 'sales_return', 'reversal_qty'],
    type: 'integer',
    description: 'Units returned or refunded. Subtracted to compute net effective sales.',
    example: '42',
    icon: RotateCcw,
  },
  {
    name: 'license_renewal_key',
    aliases: ['license_key', 'license_no', 'drug_license', 'fssai_no', 'permit_no', 'registration_key'],
    type: 'text',
    description: 'Regulatory license key or ID. Used to derive license activity status and renewal-cycle features.',
    example: 'DL/MH/2023/048291',
    notes: 'For pharma/regulated goods: demand spikes 30–90 days before expiry are auto-detected.',
    icon: Shield,
  },
  {
    name: 'license_validity',
    aliases: ['validity_date', 'expiry_date', 'renewal_date', 'valid_upto', 'license_end_date'],
    type: 'date',
    description: 'License expiry or renewal-due date. Generates days_to_expiry and cyclical renewal features.',
    example: '2024-09-30',
    notes: 'Creates license_expiry_30d_flag (demand urgency) and cyclical sin/cos features for the renewal cycle.',
    icon: Calendar,
  },
];

// Uplift coefficient table for the landing page display
interface UpliftRow {
  event: string;
  beverages: string;
  icecream: string;
  snacks: string;
  pharma: string;
  note: string;
}

const UPLIFT_TABLE: UpliftRow[] = [
  { event: 'IPL Season (Mar–May)',    beverages: '+32%', icecream: '+22%', snacks: '+28%', pharma: '—',     note: 'Peak for retail & horeca. Channel modifier applied.' },
  { event: 'Diwali',                  beverages: '+20%', icecream: '+10%', snacks: '+35%', pharma: '+5%',   note: 'Strongest festive uplift across categories.' },
  { event: 'Holi',                    beverages: '+25%', icecream: '+18%', snacks: '+22%', pharma: '—',     note: 'Regional effect — stronger in North India.' },
  { event: 'Summer (Apr–Jun)',        beverages: '+35%', icecream: '+80%', snacks: '+8%',  pharma: '+10%',  note: 'ORS, sunscreen also spike in summer.' },
  { event: 'COVID Lockdown (Severe)', beverages: '−62%', icecream: '−70%', snacks: '−50%', pharma: '+120%', note: 'Pharma demand surges; impulse categories collapse.' },
  { event: 'COVID Lockdown (Mild)',   beverages: '−18%', icecream: '−25%', snacks: '−15%', pharma: '+40%',  note: 'Auto-flagged via built-in 2020–2022 severity timeline.' },
  { event: 'State Election Week',     beverages: '−5%',  icecream: '−3%',  snacks: '−4%',  pharma: '−5%',   note: 'Minor disruption. National election = −4% additional.' },
  { event: 'License Expiry (30 days)',beverages: '—',    icecream: '—',    snacks: '—',    pharma: '+20%',  note: 'Procurement surge before regulatory license lapses.' },
];

const EXTERNAL_FIELDS: FieldDef[] = [
  {
    name: 'ipl_week_flag',
    aliases: ['ipl_flag', 'ipl_week', 'ipl', 'cricket_event'],
    type: 'boolean',
    description: 'IPL season week (Mar–May). AUTO-generated from built-in IPL calendar 2019–2025. Upload overrides auto-detection.',
    example: '1',
    notes: 'Beverages +32%, Snacks +28%, Ice cream +22%. Channel modifier: Horeca +20% extra vs retail baseline.',
    icon: Tv2,
  },
  {
    name: 'holiday_flag',
    aliases: ['is_holiday', 'public_holiday', 'national_holiday', 'festive_day'],
    type: 'boolean',
    description: 'National / state public holidays. AUTO-populated from India holiday calendar. Diwali +28%, Holi +18%, generic +8%.',
    example: '1',
    notes: 'If state column is present, state-specific holidays (e.g. Pongal for TN) are also flagged.',
    icon: Calendar,
  },
  {
    name: 'covid_flag',
    aliases: ['lockdown_level', 'covid_severity', 'restriction_level', 'pandemic_flag'],
    type: 'integer',
    description: 'COVID severity: 0=none, 1=mild (−18%), 2=moderate (−35%), 3=severe (−62%). AUTO-applied for 2020–2022.',
    example: '2',
    notes: 'Pharma is the exception — severity 3 = +120% demand (panic buying pattern).',
    icon: Shield,
  },
  {
    name: 'election_flag',
    aliases: ['election_week', 'state_election', 'national_election', 'election_period'],
    type: 'boolean',
    description: 'State or national election week. AUTO-generated from India election calendar 2019–2024. National = bigger disruption.',
    example: '0',
    notes: 'State elections: −4% to −5% demand. National elections: additional −4% on top.',
    icon: Vote,
  },
  {
    name: 'temperature',
    aliases: ['avg_temp', 'temp_celsius', 'weather_temp'],
    type: 'float',
    description: 'Average temperature (°C). Useful for ice cream (+80% in peak summer), beverages, and ORS.',
    example: '38.5',
    icon: Thermometer,
  },
  {
    name: 'weather_event',
    aliases: ['rainfall_mm', 'rain_flag', 'weather_code'],
    type: 'float',
    description: 'Rainfall (mm) or weather event severity. Heavy rain suppresses retail footfall for impulse categories.',
    example: '12.4',
    icon: Cloud,
  },
];

// ─── Mock CSV preview rows ────────────────────────────────────────────────────

const PREVIEW_ROWS_REQUIRED = [
  { date: '2023-04-03', sku_id: 'ICE_CREAM_VANILLA_500ML', sales_quantity: 1482, sales_channel: 'retail' },
  { date: '2023-04-03', sku_id: 'COLA_BEVERAGE_330ML', sales_quantity: 2108, sales_channel: 'online' },
  { date: '2023-04-10', sku_id: 'ICE_CREAM_VANILLA_500ML', sales_quantity: 1640, sales_channel: 'retail' },
  { date: '2023-04-10', sku_id: 'MINERAL_WATER_1L', sales_quantity: 3280, sales_channel: 'wholesale' },
  { date: '2023-04-17', sku_id: 'COLA_BEVERAGE_330ML', sales_quantity: 1920, sales_channel: 'retail' },
];

const PREVIEW_ROWS_OPTIONAL = [
  { date: '2023-04-03', sku_id: 'ICE_CREAM_VANILLA_500ML', sales_quantity: 1482, sales_channel: 'retail', revenue: 18240, price_per_unit: 12.3, state: 'Maharashtra', warehouse_id: 'WH-MUM-01', promo_flag: 1, stock_level: 3200 },
  { date: '2023-04-03', sku_id: 'COLA_BEVERAGE_330ML', sales_quantity: 2108, sales_channel: 'online', revenue: 25296, price_per_unit: 12.0, state: 'Delhi', warehouse_id: 'WH-DEL-02', promo_flag: 0, stock_level: 5800 },
  { date: '2023-04-10', sku_id: 'ICE_CREAM_VANILLA_500ML', sales_quantity: 1640, sales_channel: 'retail', revenue: 20172, price_per_unit: 12.3, state: 'Karnataka', warehouse_id: 'WH-BLR-01', promo_flag: 1, stock_level: 2800 },
  { date: '2023-04-10', sku_id: 'MINERAL_WATER_1L', sales_quantity: 3280, sales_channel: 'wholesale', revenue: 32800, price_per_unit: 10.0, state: 'Maharashtra', warehouse_id: 'WH-MUM-01', promo_flag: 0, stock_level: 9200 },
  { date: '2023-04-17', sku_id: 'COLA_BEVERAGE_330ML', sales_quantity: 1920, sales_channel: 'retail', revenue: 23040, price_per_unit: 12.0, state: 'Delhi', warehouse_id: 'WH-DEL-02', promo_flag: 0, stock_level: 4600 },
];

const TYPE_COLORS: Record<string, string> = {
  date:    'bg-purple-500/15 text-purple-300 border-purple-500/30',
  text:    'bg-blue-500/15 text-blue-300 border-blue-500/30',
  integer: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  float:   'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  boolean: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
};

// ─── DataFormatGuide Component ────────────────────────────────────────────────

function TypeBadge({ type }: { type: FieldDef['type'] }) {
  return (
    <span className={clsx('text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border', TYPE_COLORS[type])}>
      {type}
    </span>
  );
}

function FieldCard({ field, required }: { field: FieldDef; required: boolean }) {
  return (
    <div className={clsx(
      'rounded-xl border p-3.5 transition-all hover:scale-[1.01]',
      required
        ? 'bg-slate-800/60 border-slate-600/50 hover:border-primary-500/40'
        : 'bg-slate-800/30 border-slate-700/40 hover:border-slate-600/60',
    )}>
      <div className="flex items-start gap-3">
        <div className={clsx(
          'w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0',
          required ? 'bg-primary-500/15' : 'bg-slate-700/60',
        )}>
          <field.icon className={clsx('w-4 h-4', required ? 'text-primary-400' : 'text-slate-400')} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-0.5">
            <code className="text-sm font-bold text-white">{field.name}</code>
            <TypeBadge type={field.type} />
            {required && (
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-red-500/15 text-red-300 border-red-500/30">
                required
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed mb-1.5">{field.description}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10px]">
            <span className="text-slate-600">
              Aliases: <span className="text-slate-500">{field.aliases.slice(0, 3).join(', ')}{field.aliases.length > 3 ? ` +${field.aliases.length - 3}` : ''}</span>
            </span>
            <span className="text-slate-600">
              Example: <code className="text-emerald-400 font-mono">{field.example}</code>
            </span>
          </div>
          {field.notes && (
            <p className="text-[10px] text-slate-600 mt-1.5 flex items-start gap-1">
              <Info className="w-3 h-3 flex-shrink-0 mt-px text-slate-600" />
              {field.notes}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function CsvPreviewTable({ rows, title, badge }: {
  rows: Record<string, string | number>[],
  title: string,
  badge: string,
}) {
  if (rows.length === 0) return null;
  const cols = Object.keys(rows[0]);

  const isRequired = (col: string) => ['date', 'sku_id', 'sales_quantity', 'sales_channel'].includes(col);

  return (
    <div>
      <div className="flex items-center gap-3 mb-3">
        <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
        <span className="text-sm font-semibold text-white">{title}</span>
        <span className="text-[10px] bg-slate-700 text-slate-400 rounded-full px-2 py-0.5">{badge}</span>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-700/60">
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-slate-800/80 border-b border-slate-700/60">
              {cols.map((col) => (
                <th key={col} className={clsx(
                  'px-3 py-2.5 text-left font-semibold whitespace-nowrap',
                  isRequired(col) ? 'text-primary-300' : 'text-slate-400',
                )}>
                  <div className="flex items-center gap-1.5">
                    {col}
                    {isRequired(col) && <span className="text-[8px] text-red-400 font-bold">*</span>}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i} className={clsx(
                'border-b border-slate-800/60 hover:bg-slate-800/30 transition-colors',
                i % 2 === 0 ? 'bg-slate-900/20' : '',
              )}>
                {cols.map((col) => (
                  <td key={col} className={clsx(
                    'px-3 py-2 whitespace-nowrap font-mono',
                    col === 'date' ? 'text-purple-300' :
                    col === 'sku_id' ? 'text-blue-300' :
                    col === 'sales_quantity' ? 'text-emerald-300' :
                    col === 'sales_channel' ? 'text-amber-300' :
                    typeof row[col] === 'number' ? 'text-cyan-300' :
                    'text-slate-300',
                  )}>
                    {String(row[col])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="px-3 py-2 bg-slate-800/40 border-t border-slate-700/40 flex items-center justify-between">
          <span className="text-[10px] text-slate-600">
            <span className="text-red-400 font-bold">*</span> Required columns are highlighted
          </span>
          <span className="text-[10px] text-slate-600">Showing {rows.length} sample rows</span>
        </div>
      </div>
    </div>
  );
}

function UpliftWeightsTable() {
  const AUTO_FIELDS = ['ipl_week_flag', 'holiday_flag', 'covid_flag', 'election_flag'];

  return (
    <div className="card p-5 mt-4">
      <div className="flex items-center gap-2 mb-4">
        <TrendingUp className="w-4 h-4 text-primary-400" />
        <h3 className="text-sm font-semibold text-white">Business Event Uplift Coefficients</h3>
        <span className="ml-auto text-[10px] bg-slate-700 text-slate-400 rounded-full px-2 py-0.5">
          Applied per-category in feature engineering
        </span>
      </div>

      {/* Auto-generated note */}
      <div className="flex flex-wrap gap-2 mb-4">
        {AUTO_FIELDS.map((f) => (
          <span key={f} className="flex items-center gap-1.5 text-[10px] bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full px-2.5 py-1 font-medium">
            <Zap className="w-3 h-3" /> {f} — auto-generated
          </span>
        ))}
      </div>
      <p className="text-[11px] text-slate-500 mb-4">
        These events are auto-flagged from built-in calendars (IPL 2019–2025, India holidays, COVID 2020–2022, elections 2019–2024).
        You can upload your own event CSV to override. Coefficients below are category-specific float multipliers applied as features — <span className="text-white">not hard-coded adjustments</span>. The model learns from them.
      </p>

      <div className="overflow-x-auto rounded-xl border border-slate-700/60">
        <table className="w-full text-[11px] border-collapse">
          <thead>
            <tr className="bg-slate-800/80 border-b border-slate-700/60">
              <th className="px-3 py-2.5 text-left text-slate-400 font-semibold">Event</th>
              <th className="px-3 py-2.5 text-center text-blue-300 font-semibold">Beverages 🥤</th>
              <th className="px-3 py-2.5 text-center text-cyan-300 font-semibold">Ice Cream 🍦</th>
              <th className="px-3 py-2.5 text-center text-amber-300 font-semibold">Snacks 🍿</th>
              <th className="px-3 py-2.5 text-center text-emerald-300 font-semibold">Pharma 💊</th>
              <th className="px-3 py-2.5 text-left text-slate-500 font-semibold">Note</th>
            </tr>
          </thead>
          <tbody>
            {UPLIFT_TABLE.map((row, i) => {
              const isNeg = (v: string) => v.startsWith('−') || v.startsWith('-');
              const cls = (v: string) => v === '—' ? 'text-slate-600' : isNeg(v) ? 'text-red-400 font-semibold' : 'text-emerald-400 font-semibold';
              return (
                <tr key={i} className={clsx('border-b border-slate-800/60 hover:bg-slate-800/30', i % 2 === 0 ? 'bg-slate-900/20' : '')}>
                  <td className="px-3 py-2.5 text-slate-200 whitespace-nowrap font-medium">{row.event}</td>
                  <td className={clsx('px-3 py-2.5 text-center font-mono', cls(row.beverages))}>{row.beverages}</td>
                  <td className={clsx('px-3 py-2.5 text-center font-mono', cls(row.icecream))}>{row.icecream}</td>
                  <td className={clsx('px-3 py-2.5 text-center font-mono', cls(row.snacks))}>{row.snacks}</td>
                  <td className={clsx('px-3 py-2.5 text-center font-mono', cls(row.pharma))}>{row.pharma}</td>
                  <td className="px-3 py-2.5 text-slate-500 text-[10px]">{row.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-slate-600 mt-2">
        Combined event index uses geometric mean of all active multipliers. Models also learn channel-level modifiers: e.g. IPL + Horeca channel = additional +20% vs retail baseline.
      </p>
    </div>
  );
}

function DataFormatGuide() {
  const [activeTab, setActiveTab] = useState<'required' | 'optional' | 'external'>('required');
  const [previewMode, setPreviewMode] = useState<'minimal' | 'full'>('minimal');

  const tabs = [
    { id: 'required' as const, label: 'Required Fields', count: REQUIRED_FIELDS.length, color: 'text-red-400', activeBg: 'bg-red-500/15 border-red-500/30 text-red-300' },
    { id: 'optional' as const, label: 'Optional Fields', count: OPTIONAL_FIELDS.length, color: 'text-amber-400', activeBg: 'bg-amber-500/15 border-amber-500/30 text-amber-300' },
    { id: 'external' as const, label: 'External / Contextual', count: EXTERNAL_FIELDS.length, color: 'text-blue-400', activeBg: 'bg-blue-500/15 border-blue-500/30 text-blue-300' },
  ];

  return (
    <section id="data-format" className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
      {/* Header */}
      <div className="text-center mb-8">
        <div className="inline-flex items-center gap-2 text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full px-3 py-1 mb-4 font-medium">
          <Table2 className="w-3 h-3" /> Data Format Guide
        </div>
        <h2 className="text-2xl font-bold text-white mb-2">How Should My File Look?</h2>
        <p className="text-slate-400 text-sm max-w-2xl mx-auto">
          DemandIQ auto-detects column names using fuzzy matching — exact names aren't required.
          Below are the canonical field names, accepted aliases, and example values.
        </p>
      </div>

      {/* Summary pills */}
      <div className="flex flex-wrap gap-3 justify-center mb-8">
        {[
          { label: '4 Required fields', color: 'bg-red-500/10 text-red-400 border-red-500/20' },
          { label: '10 Optional fields incl. license & pack type', color: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
          { label: '6 External / contextual fields — 4 auto-generated', color: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
          { label: 'CSV, XLSX, XLS accepted', color: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
          { label: 'Fuzzy column name matching', color: 'bg-purple-500/10 text-purple-400 border-purple-500/20' },
        ].map((p) => (
          <span key={p.label} className={clsx('text-xs px-3 py-1.5 rounded-full border font-medium', p.color)}>
            {p.label}
          </span>
        ))}
      </div>

      {/* Tab bar */}
      <div className="flex gap-1.5 mb-6 p-1 bg-slate-800/50 rounded-xl border border-slate-700/50 w-fit mx-auto">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={clsx(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium transition-all',
              activeTab === tab.id
                ? `border ${tab.activeBg}`
                : 'text-slate-500 hover:text-slate-300',
            )}
          >
            {tab.label}
            <span className={clsx(
              'text-[10px] px-1.5 py-0.5 rounded-full font-bold',
              activeTab === tab.id ? 'bg-white/15' : 'bg-slate-700 text-slate-500',
            )}>
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Field cards */}
      <div className={clsx(
        'grid gap-3 mb-8',
        activeTab === 'required' ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
      )}>
        {activeTab === 'required' && REQUIRED_FIELDS.map((f) => <FieldCard key={f.name} field={f} required />)}
        {activeTab === 'optional' && OPTIONAL_FIELDS.map((f) => <FieldCard key={f.name} field={f} required={false} />)}
        {activeTab === 'external' && EXTERNAL_FIELDS.map((f) => <FieldCard key={f.name} field={f} required={false} />)}
      </div>

      {/* Uplift weights — show only on external tab */}
      {activeTab === 'external' && <UpliftWeightsTable />}

      {/* CSV Preview */}
      <div className="card p-5 mt-4">
        <div className="flex items-center justify-between mb-5 flex-wrap gap-3">
          <div>
            <h3 className="text-sm font-semibold text-white mb-0.5">Sample File Preview</h3>
            <p className="text-[11px] text-slate-500">This is what your uploaded file will look like after column mapping.</p>
          </div>
          <div className="flex items-center gap-1.5 p-1 bg-slate-800 rounded-lg border border-slate-700">
            <button
              onClick={() => setPreviewMode('minimal')}
              className={clsx('px-3 py-1.5 rounded-md text-xs font-medium transition-all', previewMode === 'minimal' ? 'bg-primary-500/20 text-primary-300 border border-primary-500/30' : 'text-slate-500 hover:text-slate-300')}
            >
              Required only
            </button>
            <button
              onClick={() => setPreviewMode('full')}
              className={clsx('px-3 py-1.5 rounded-md text-xs font-medium transition-all', previewMode === 'full' ? 'bg-primary-500/20 text-primary-300 border border-primary-500/30' : 'text-slate-500 hover:text-slate-300')}
            >
              With optional fields
            </button>
          </div>
        </div>

        {previewMode === 'minimal' ? (
          <CsvPreviewTable
            rows={PREVIEW_ROWS_REQUIRED}
            title="sales_data.csv — minimal format"
            badge="4 columns"
          />
        ) : (
          <CsvPreviewTable
            rows={PREVIEW_ROWS_OPTIONAL}
            title="sales_data.csv — full format"
            badge="10 columns"
          />
        )}

        {/* Column legend */}
        <div className="mt-4 flex flex-wrap gap-3 text-[10px] text-slate-500">
          {[
            ['text-purple-300', 'date'],
            ['text-blue-300', 'sku_id'],
            ['text-emerald-300', 'numeric (qty)'],
            ['text-amber-300', 'categorical'],
            ['text-cyan-300', 'numeric (other)'],
          ].map(([cls, label]) => (
            <span key={label} className="flex items-center gap-1.5">
              <span className={clsx('font-mono font-semibold', cls)}>■</span> {label}
            </span>
          ))}
        </div>

        {/* Download sample */}
        <div className="mt-5 pt-4 border-t border-slate-700/50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-white">Download sample template</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              3 SKUs · 3 years · 2,808 rows · FMCG synthetic data. Ready to upload directly.
            </p>
          </div>
          <a
            href="/sample_data/sales_data.csv"
            download="demandiq_sample_sales.csv"
            className="btn-secondary text-sm px-4 py-2 flex-shrink-0"
          >
            <Download className="w-4 h-4" />
            Download sales_data.csv
          </a>
        </div>
      </div>

      {/* Acceptance rules note */}
      <div className="mt-4 p-4 rounded-xl bg-slate-800/30 border border-slate-700/30 flex items-start gap-3">
        <Info className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
        <div className="text-[11px] text-slate-400 space-y-1">
          <p><span className="text-white font-medium">Column names don't need to be exact.</span> DemandIQ uses fuzzy matching — <code className="text-emerald-400">order_date</code>, <code className="text-emerald-400">sale_date</code>, <code className="text-emerald-400">transaction_date</code> are all recognised as <code className="text-primary-400">date</code>. You can also remap columns manually in the wizard.</p>
          <p><span className="text-white font-medium">Multiple files welcome.</span> Upload a separate holidays CSV, external events file, or inventory file alongside your sales file — the wizard will guide you through joining them on date + SKU.</p>
          <p><span className="text-white font-medium">More columns = better forecasts.</span> Optional fields like <code className="text-emerald-400">promo_flag</code>, <code className="text-emerald-400">state</code>, and <code className="text-emerald-400">stock_level</code> unlock multivariate models and gap analysis.</p>
        </div>
      </div>
    </section>
  );
}

const PIPELINE_STEPS = [
  { icon: Upload, label: 'Upload & Map', desc: 'Drag-drop CSV/Excel. Auto-detects columns.' },
  { icon: ShieldCheck, label: 'Clean & Validate', desc: 'Detects outliers, gaps, duplicates automatically.' },
  { icon: Zap, label: 'Feature Engineering', desc: 'Lags, rolling stats, seasonality, events.' },
  { icon: Activity, label: 'Train Models', desc: '10 models per SKU, best selected by RMSE.' },
  { icon: BarChart2, label: 'Forecast & Insights', desc: 'Point forecasts + CI bands + analytics.' },
];

// ─── Sub-components ───────────────────────────────────────────────────────────

function RiskBadge({ risk }: { risk: string }) {
  const cfg: Record<string, string> = {
    high: 'bg-red-500/15 text-red-400 border border-red-500/30',
    medium: 'bg-amber-500/15 text-amber-400 border border-amber-500/30',
    low: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30',
    critical: 'bg-red-600/20 text-red-300 border border-red-600/40',
  };
  return (
    <span className={clsx('text-[10px] font-semibold uppercase tracking-wide px-2 py-0.5 rounded-full', cfg[risk] ?? cfg.low)}>
      {risk}
    </span>
  );
}

function DemoForecastChart() {
  const [activeSku, setActiveSku] = useState<'icecream' | 'cola' | 'water'>('icecream');

  const datasets = {
    icecream: { data: DEMO_FORECAST_ICE_CREAM, label: 'ICE CREAM VANILLA 500ML', hasFuture: true },
    cola: { data: DEMO_COLA, label: 'COLA BEVERAGE 330ML', hasFuture: false },
    water: { data: DEMO_WATER, label: 'MINERAL WATER 1L', hasFuture: false },
  };

  const { data, label, hasFuture } = datasets[activeSku];

  return (
    <div className="space-y-3">
      {/* SKU tabs */}
      <div className="flex gap-1.5 flex-wrap">
        {([
          ['icecream', 'Ice Cream 🍦'],
          ['cola', 'Cola 🥤'],
          ['water', 'Water 💧'],
        ] as [typeof activeSku, string][]).map(([id, lbl]) => (
          <button
            key={id}
            onClick={() => setActiveSku(id)}
            className={clsx(
              'px-3 py-1 rounded-lg text-xs font-medium transition-all',
              activeSku === id
                ? 'bg-primary-500 text-white shadow-lg shadow-primary-500/25'
                : 'bg-slate-700/60 text-slate-400 hover:text-white hover:bg-slate-600/60'
            )}
          >
            {lbl}
          </button>
        ))}
      </div>

      <p className="text-xs text-slate-500 font-mono">{label} · Prophet model · 2023 actuals + 6-month forecast</p>

      <ResponsiveContainer width="100%" height={220}>
        <ComposedChart data={data} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
          <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} />
          <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickLine={false} axisLine={false} />
          <Tooltip
            contentStyle={{ background: '#1E293B', border: '1px solid rgba(148,163,184,0.15)', borderRadius: 8, fontSize: 11 }}
            labelStyle={{ color: '#94a3b8' }}
          />
          {hasFuture && (
            <>
              <Area dataKey="hi80" stroke="none" fill="rgba(16,185,129,0.12)" name="95% CI upper" />
              <Area dataKey="lo80" stroke="none" fill="rgba(16,185,129,0.0)" name="95% CI lower" />
            </>
          )}
          <Line dataKey="actual" stroke="#3B82F6" strokeWidth={2} dot={false} name="Actual" connectNulls={false} />
          <Line dataKey="fitted" stroke="#F59E0B" strokeWidth={1.5} dot={false} strokeDasharray="4 2" name="Fitted" connectNulls={false} />
          {hasFuture && (
            <Line dataKey="forecast" stroke="#10B981" strokeWidth={2} dot={false} name="Forecast" connectNulls={false} />
          )}
          {hasFuture && (
            <ReferenceLine x="Dec 23" stroke="rgba(148,163,184,0.4)" strokeDasharray="4 4" label={{ value: 'Today', position: 'top', fontSize: 9, fill: '#64748b' }} />
          )}
        </ComposedChart>
      </ResponsiveContainer>

      <div className="flex gap-4 text-xs text-slate-500">
        <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-blue-500 inline-block rounded" />Actual</span>
        <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-amber-500 inline-block rounded" style={{ backgroundImage: 'repeating-linear-gradient(90deg, #F59E0B 0 4px, transparent 4px 8px)', background: 'none', borderBottom: '2px dashed #F59E0B', width: 16 }} />Fitted</span>
        {hasFuture && <span className="flex items-center gap-1.5"><span className="w-4 h-0.5 bg-emerald-500 inline-block rounded" />Forecast</span>}
        {hasFuture && <span className="flex items-center gap-1.5"><span className="w-4 h-3 bg-emerald-500/20 inline-block rounded" />80% CI</span>}
      </div>
    </div>
  );
}

function DemoModelPie() {
  return (
    <ResponsiveContainer width="100%" height={160}>
      <PieChart>
        <Pie data={DEMO_MODEL_DIST} dataKey="value" cx="40%" cy="50%" innerRadius={45} outerRadius={70} paddingAngle={2}>
          {DEMO_MODEL_DIST.map((entry) => (
            <Cell key={entry.name} fill={entry.fill} />
          ))}
        </Pie>
        <Legend
          layout="vertical"
          align="right"
          verticalAlign="middle"
          iconType="circle"
          iconSize={8}
          formatter={(value) => <span style={{ color: '#94a3b8', fontSize: 11 }}>{value}</span>}
        />
        <Tooltip
          contentStyle={{ background: '#1E293B', border: '1px solid rgba(148,163,184,0.15)', borderRadius: 8, fontSize: 11 }}
          formatter={(v: number) => [`${v}% of SKUs`, '']}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

function DemoGapBar() {
  return (
    <ResponsiveContainer width="100%" height={110}>
      <BarChart data={DEMO_GAPS} layout="vertical" margin={{ left: 0, right: 10 }}>
        <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 9, fill: '#64748b' }} tickLine={false} tickFormatter={(v) => `${v}%`} />
        <YAxis type="category" dataKey="sku" tick={{ fontSize: 9, fill: '#94a3b8' }} tickLine={false} width={80}
          tickFormatter={(v: string) => v.split('_').slice(0, 2).join('_')} />
        <Tooltip
          contentStyle={{ background: '#1E293B', border: '1px solid rgba(148,163,184,0.15)', borderRadius: 8, fontSize: 11 }}
          formatter={(v: number) => [`${v}% fulfillment rate`, '']}
        />
        <Bar dataKey="fulfillment" radius={[0, 4, 4, 0]}>
          {DEMO_GAPS.map((g) => (
            <Cell key={g.sku} fill={g.risk === 'high' ? '#EF4444' : g.risk === 'medium' ? '#F59E0B' : '#10B981'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

// ─── Main Landing Page ────────────────────────────────────────────────────────

export default function LandingPage() {
  const navigate = useNavigate();
  const { isDark, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-[#0F172A] text-white">

      {/* ── Nav ── */}
      <nav className="sticky top-0 z-50 border-b border-slate-800 bg-[#0F172A]/90 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary-500 rounded-lg flex items-center justify-center shadow-lg shadow-primary-500/30">
              <TrendingUp className="w-4 h-4 text-white" />
            </div>
            <span className="text-lg font-bold tracking-tight">DemandIQ</span>
            <span className="hidden sm:block text-xs bg-primary-500/15 text-primary-400 px-2 py-0.5 rounded-full border border-primary-500/25 font-medium">Beta</span>
          </div>
          <div className="flex items-center gap-2">
            <a href="#data-format" className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-slate-700/50 transition-colors">
              <Table2 className="w-3.5 h-3.5" /> Data Format
            </a>
            <a href="#demo" className="hidden sm:flex items-center gap-1.5 text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg hover:bg-slate-700/50 transition-colors">
              <BarChart2 className="w-3.5 h-3.5" /> Live Demo
            </a>
            <button onClick={toggleTheme} className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700/50 transition-colors">
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => navigate('/app')}
              className="btn-primary text-sm px-4 py-2"
            >
              Start Forecasting
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-16 pb-12">
        <div className="text-center max-w-3xl mx-auto mb-12">
          <div className="inline-flex items-center gap-2 text-xs bg-primary-500/10 text-primary-400 border border-primary-500/20 rounded-full px-3 py-1 mb-6 font-medium">
            <Star className="w-3 h-3" /> Universal AI-Powered Demand Forecasting
          </div>
          <h1 className="text-4xl sm:text-5xl font-extrabold text-white leading-tight tracking-tight mb-4">
            Forecast Demand.<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-primary-400 to-violet-400">
              Eliminate Stockouts.
            </span>
          </h1>
          <p className="text-slate-400 text-lg leading-relaxed mb-8">
            Upload your sales data and get SKU-level demand forecasts in minutes —
            powered by Prophet, XGBoost, LightGBM and 7 other models with automatic best-model selection.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={() => navigate('/app')}
              className="btn-primary px-6 py-3 text-base justify-center"
            >
              <Upload className="w-4 h-4" />
              Upload Your Data
              <ChevronRight className="w-4 h-4" />
            </button>
            <a href="#data-format" className="btn-secondary px-6 py-3 text-base justify-center">
              <Table2 className="w-4 h-4" />
              Data Format Guide
            </a>
            <a href="#demo" className="btn-secondary px-6 py-3 text-base justify-center">
              <BarChart2 className="w-4 h-4" />
              See Live Demo
            </a>
          </div>
        </div>

        {/* Stat pills */}
        <div className="flex flex-wrap gap-3 justify-center text-sm text-slate-400">
          {[
            ['10', 'ML Models'],
            ['8', 'Accuracy Metrics'],
            ['6', 'Forecast Horizons'],
            ['∞', 'SKUs Supported'],
            ['CSV & Excel', 'Input Formats'],
          ].map(([v, l]) => (
            <div key={l} className="flex items-center gap-2 bg-slate-800/60 border border-slate-700/60 rounded-full px-4 py-1.5">
              <span className="font-bold text-white">{v}</span>
              <span>{l}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── Pipeline Steps ── */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-12">
        <div className="relative">
          {/* connector line */}
          <div className="absolute top-6 left-[10%] right-[10%] h-px bg-gradient-to-r from-transparent via-slate-700 to-transparent hidden lg:block" />
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {PIPELINE_STEPS.map((step, i) => (
              <div key={step.label} className="flex flex-col items-center text-center gap-2 p-4 rounded-xl bg-slate-800/40 border border-slate-700/40 hover:border-primary-500/30 hover:bg-slate-800/70 transition-all">
                <div className="w-10 h-10 rounded-xl bg-primary-500/10 border border-primary-500/20 flex items-center justify-center flex-shrink-0 relative z-10">
                  <step.icon className="w-5 h-5 text-primary-400" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">{i + 1}. {step.label}</div>
                  <div className="text-[10px] text-slate-500 mt-0.5 leading-tight">{step.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Data Format Guide ── */}
      <DataFormatGuide />

      {/* ── Live Demo Section ── */}
      <section id="demo" className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold text-white mb-2">Live Demo — FMCG Sample Dataset</h2>
          <p className="text-slate-400 text-sm">
            3 SKUs · 3 years of weekly sales · Maharashtra, Karnataka, Delhi ·
            <span className="text-primary-400 font-medium"> Pre-trained results shown below</span>
          </p>
        </div>

        {/* Row 1: Forecast chart + Model distribution */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">

          {/* Forecast chart — spans 2 cols */}
          <div className="lg:col-span-2 card p-5">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Demand Forecast</h3>
                <p className="text-[11px] text-slate-500">Actuals + fitted + 6-month forward forecast</p>
              </div>
              <span className="text-[10px] bg-emerald-500/15 text-emerald-400 border border-emerald-500/25 rounded-full px-2 py-0.5 font-medium">
                RMSE 48.2 · R² 0.96
              </span>
            </div>
            <DemoForecastChart />
          </div>

          {/* Model distribution */}
          <div className="card p-5 flex flex-col">
            <h3 className="text-sm font-semibold text-white mb-1">Best Model per SKU</h3>
            <p className="text-[11px] text-slate-500 mb-3">Auto-selected by hold-out RMSE</p>
            <DemoModelPie />
            <div className="mt-3 space-y-2">
              {DEMO_METRICS.map((m) => (
                <div key={m.sku} className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 truncate max-w-[120px]">{m.sku.split('_').slice(0, 2).join(' ')}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500">{m.model}</span>
                    <span className="text-emerald-400 font-medium">{m.mape}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Row 2: Gap analysis + Recommendations + Metrics */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">

          {/* Supply Gap */}
          <div className="card p-5">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="text-sm font-semibold text-white">Demand–Supply Gap</h3>
                <p className="text-[11px] text-slate-500">Historical fulfillment rate vs forecast</p>
              </div>
              <AlertTriangle className="w-4 h-4 text-amber-400 flex-shrink-0" />
            </div>
            <DemoGapBar />
            <div className="mt-3 space-y-2">
              {DEMO_GAPS.map((g) => (
                <div key={g.sku} className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 truncate">{g.sku.split('_').slice(0, 2).join(' ')}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-slate-300 font-medium">{g.fulfillment}%</span>
                    <RiskBadge risk={g.risk} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recommendations */}
          <div className="lg:col-span-2 card p-5">
            <div className="flex items-center gap-2 mb-4">
              <Lightbulb className="w-4 h-4 text-amber-400" />
              <h3 className="text-sm font-semibold text-white">AI Recommendations</h3>
              <span className="ml-auto text-[10px] bg-slate-700 text-slate-400 rounded-full px-2 py-0.5">{DEMO_RECOMMENDATIONS.length} insights</span>
            </div>
            <div className="space-y-2.5">
              {DEMO_RECOMMENDATIONS.map((r, i) => (
                <div key={i} className={clsx('flex items-start gap-3 p-3 rounded-xl border', r.bg)}>
                  <r.icon className={clsx('w-4 h-4 flex-shrink-0 mt-0.5', r.color)} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-slate-300 leading-relaxed">{r.text}</p>
                  </div>
                  <span className={clsx('text-[10px] font-medium px-2 py-0.5 rounded-full flex-shrink-0 whitespace-nowrap', r.tagColor)}>
                    {r.tag}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Row 3: Accuracy metrics summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
          {[
            { label: 'Avg MAPE', value: '4.4%', sub: 'across 3 SKUs', trend: 'down', good: true },
            { label: 'Avg R²', value: '0.957', sub: 'model fit quality', trend: 'up', good: true },
            { label: 'Avg RMSE', value: '67.5', sub: 'units (weekly)', trend: null, good: null },
            { label: 'SKUs at Risk', value: '1 / 3', sub: 'supply gap detected', trend: null, good: false },
          ].map((card) => (
            <div key={card.label} className="card p-4">
              <div className="text-[11px] text-slate-500 mb-1">{card.label}</div>
              <div className="flex items-baseline gap-1.5">
                <span className={clsx('text-xl font-bold', card.good === true ? 'text-emerald-400' : card.good === false ? 'text-amber-400' : 'text-white')}>
                  {card.value}
                </span>
                {card.trend && (
                  card.trend === 'down'
                    ? <ArrowDownRight className="w-3.5 h-3.5 text-emerald-400" />
                    : <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400" />
                )}
              </div>
              <div className="text-[10px] text-slate-600 mt-0.5">{card.sub}</div>
            </div>
          ))}
        </div>

        {/* CTA */}
        <div className="card p-8 text-center bg-gradient-to-br from-primary-500/10 to-violet-500/10 border-primary-500/20">
          <Package className="w-10 h-10 text-primary-400 mx-auto mb-3" />
          <h3 className="text-xl font-bold text-white mb-2">Ready to forecast your SKUs?</h3>
          <p className="text-slate-400 text-sm mb-6 max-w-lg mx-auto">
            Upload your sales CSV or Excel file. DemandIQ auto-detects columns, cleans the data,
            engineers features, and trains the best model for each SKU — in one guided workflow.
          </p>
          <button
            onClick={() => navigate('/app')}
            className="btn-primary px-8 py-3 text-base mx-auto justify-center"
          >
            <Upload className="w-5 h-5" />
            Upload Your Sales Data
            <ChevronRight className="w-5 h-5" />
          </button>
          <p className="text-[11px] text-slate-600 mt-3">Supports CSV, XLSX, XLS · No account required</p>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="border-t border-slate-800 py-6">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-3.5 h-3.5 text-primary-500/60" />
            <span>DemandIQ · Universal Demand Forecasting Platform</span>
          </div>
          <div className="flex items-center gap-4">
            <span>FastAPI · React · Prophet · XGBoost · LightGBM</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
