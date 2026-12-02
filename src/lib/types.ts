/** Types du projet Supabase « E-LIFE APP » */
export type Role = 'admin' | 'integrateur' | 'commercial' | 'electricien' | 'technicien_reseau'
export type ClientType = 'particulier' | 'entreprise'
export type ContactRole = 'proprietaire' | 'architecte' | 'electricien' | 'gestionnaire' | 'autre'
export type InstallationType = 'residentiel' | 'tertiaire'
export type SiteStatus = 'etude' | 'chantier' | 'service' | 'maintenance' | 'archive'
export type Platform = 'loxone' | 'home_assistant' | 'tuya' | 'mixte' | 'wifi' | 'gsm' | 'videosurveillance' | 'autre'
export type VaultCategory = 'loxone' | 'home_assistant' | 'tuya' | 'autre' | 'reseau' | 'video' | 'energie'
export type RenewalKind = 'nabu_casa' | 'dns' | 'maintenance' | 'licence' | 'abonnement' | 'autre'
export type QuoteType = 'proforma' | 'devis'
export type QuoteStatus = 'brouillon' | 'envoye' | 'accepte' | 'refuse' | 'expire' | 'converti'
export type InvoiceStatus = 'brouillon' | 'emise' | 'annulee'
export type CreditStatus = 'brouillon' | 'emis' | 'annule'
export type PaymentStatus = 'impaye' | 'partiel' | 'paye'
export type PaymentMethod = 'especes' | 'mobile_money' | 'virement' | 'cheque' | 'carte'
export type FileKind = 'schema_electrique' | 'plan_implantation' | 'sauvegarde_loxone' | 'snapshot_home_assistant' | 'pv_reception' | 'fiche_intervention' | 'photo' | 'autre'

export interface Profile {
  id: string
  email: string
  full_name: string
  phone: string | null
  role: Role
  vault_access: boolean
  must_change_password: boolean
  is_active: boolean
  color: string
  avatar: string | null
  created_at: string
}

export interface Company {
  id: number
  name: string
  legal_form: string | null
  address: string | null
  city: string | null
  phone: string | null
  mobile: string | null
  email: string | null
  website: string | null
  ncc: string | null
  rccm: string | null
  tax_center: string | null
  tax_regime: string | null
  bank_details: string | null
  manager_name: string | null
  manager_title: string
  signature_city: string
  default_vat_rate: number
  quote_validity_days: number
  payment_terms_days: number
  default_installments: { label: string; pct: number }[]
  invoice_footer: string | null
  quote_footer: string | null
}

export interface Client {
  id: string
  type: ClientType
  name: string
  ncc: string | null
  rccm: string | null
  phone: string | null
  email: string | null
  address: string | null
  city: string | null
  notes: string | null
  created_at: string
}

export interface Contact {
  id: string
  client_id: string
  role: ContactRole
  name: string
  company: string | null
  phone: string | null
  email: string | null
  notes: string | null
}

export interface Site {
  id: string
  client_id: string
  name: string
  address: string | null
  city: string | null
  installation_type: InstallationType
  platform: Platform
  /** Solutions installées (la première = principale, recopiée dans platform) */
  solutions: Platform[]
  status: SiteStatus
  commissioned_at: string | null
  maintenance_until: string | null
  notes: string | null
  created_at: string
}

export interface Renewal {
  id: string
  site_id: string
  kind: RenewalKind
  label: string
  due_date: string
  amount: number | null
  done: boolean
  notes: string | null
}

export interface SiteFile {
  id: string
  site_id: string
  kind: FileKind
  path: string
  file_name: string
  size_bytes: number | null
  mime_type: string | null
  notes: string | null
  uploaded_by: string | null
  created_at: string
}

export interface VaultEntry {
  id: string
  site_id: string
  category: VaultCategory
  title: string
  platform_name: string | null
  notes: string | null
  updated_at: string
  updated_by: string | null
}

export interface VaultField {
  id: string
  entry_id: string
  position: number
  label: string
  value_text: string | null
  is_secret: boolean
  updated_at: string
}

export interface VaultAccess {
  id: number
  user_id: string | null
  action: 'reveal' | 'copy'
  field_label: string | null
  entry_title: string | null
  site_id: string | null
  site_name: string | null
  client_name: string | null
  created_at: string
}

export interface CatalogItem {
  id: string
  code: string
  category: string
  label: string
  description: string | null
  unit: string
  unit_price: number | null
  is_active: boolean
}

export interface SaleLine {
  id?: string
  catalog_id: string | null
  position: number
  label: string
  quantity: number
  unit_price_ht: number
  discount_pct: number
  vat_rate: number
}

export interface Installment {
  id?: string
  position: number
  label: string
  pct: number
}

interface DocBase {
  id: string
  client_id: string
  notes: string | null
  total_ht: number
  total_vat: number
  total_ttc: number
  created_at: string
}

export interface Quote extends DocBase {
  doc_type: QuoteType
  number: string
  site_id: string | null
  title: string | null
  status: QuoteStatus
  issue_date: string
  valid_until: string | null
}

export interface Invoice extends DocBase {
  number: string | null
  site_id: string | null
  quote_id: string | null
  title: string | null
  status: InvoiceStatus
  issue_date: string | null
  due_date: string | null
  amount_credited: number
  amount_paid: number
  payment_status: PaymentStatus
  cancel_reason: string | null
}

export interface CreditNote extends DocBase {
  number: string | null
  invoice_id: string
  status: CreditStatus
  issue_date: string | null
  reason: string
}

export interface Payment {
  id: string
  invoice_id: string
  installment_id: string | null
  amount: number
  method: PaymentMethod
  paid_at: string
  reference: string | null
  notes: string | null
}

export interface AuditEntry {
  id: number
  actor_id: string | null
  action: string
  entity: string
  entity_id: string | null
  summary: string | null
  changes: Record<string, unknown> | null
  created_at: string
}

export interface Kpis {
  month_revenue: number | null
  month_collected: number | null
  receivables: number | null
  overdue_invoices: number | null
  quotes_pending: number | null
  quotes_pending_amount: number | null
  sites_by_platform: Partial<Record<Platform, number>>
  sites_by_status: Partial<Record<SiteStatus, number>>
  renewals_due: number
}

export interface SearchHit {
  kind: 'client' | 'site' | 'acces'
  id: string
  title: string
  subtitle: string
  site_id: string | null
  client_id: string | null
}

// ---------------------------------------------------------------- Supervision temps réel
export type LiveState = 'inconnu' | 'en_ligne' | 'hors_ligne' | 'alerte'
export type EventSeverity = 'info' | 'avertissement' | 'critique'
export type MonitorSystem = 'home_assistant' | 'loxone' | 'tuya' | 'autre'
export interface SiteMonitor {
  id: string
  site_id: string
  system: MonitorSystem
  label: string | null
  enabled: boolean
  token_hint: string | null
  heartbeat_minutes: number
  offline_after_minutes: number
  created_at: string
  token_rotated_at: string | null
}
export interface LiveStatus {
  monitor_id: string
  site_id: string
  state: LiveState
  last_seen_at: string | null
  state_since: string
  data: Record<string, unknown>
  open_alerts: number
  updated_at: string
}
export interface SiteEvent {
  id: number
  site_id: string
  monitor_id: string | null
  occurred_at: string
  severity: EventSeverity
  kind: string
  title: string
  detail: Record<string, unknown> | null
  source: 'site' | 'systeme'
  acknowledged_at: string | null
  acknowledged_by: string | null
}

// ---------------------------------------------------------------- Chantiers & interventions
export type InterventionType = 'inspection' | 'releve_reseau' | 'installation' | 'modification' | 'maintenance' | 'depannage' | 'visite'
export type InterventionStatus = 'a_planifier' | 'planifie' | 'en_cours' | 'en_attente' | 'termine' | 'annule'
export type InterventionPriority = 'basse' | 'normale' | 'haute' | 'urgente'
export type MaterialStatus = 'a_prevoir' | 'commande' | 'en_stock' | 'sur_site'
export interface Intervention {
  id: string
  number: string
  site_id: string
  type: InterventionType
  status: InterventionStatus
  priority: InterventionPriority
  title: string
  description: string | null
  requested_by: string | null
  requested_at: string
  planned_start: string | null
  planned_end: string | null
  assignees: string[]
  access_notes: string | null
  contractor_cost: number | null
  completed_at: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
export interface InterventionMaterial {
  id: string
  intervention_id: string
  catalog_item_id: string | null
  label: string
  quantity: number
  unit: string
  status: MaterialStatus
  notes: string | null
  position: number
}
export interface InterventionNote {
  id: string
  intervention_id: string
  author_id: string | null
  body: string
  created_at: string
}

// ---------------------------------------------------------------- Inspections électriques
export type InspectionCategory = 'disjoncteur' | 'differentiel' | 'dpn' | 'interrupteur' | 'prise' | 'alim_camera' | 'cablage' | 'tableau'
  | 'cable_reseau' | 'prise_rj45' | 'camera' | 'switch' | 'point_acces' | 'nvr' | 'baie' | 'autre'
export type InspectionAction = 'remplacer' | 'creer' | 'reparer' | 'controler'
export type InspectionUrgency = 'normale' | 'prioritaire' | 'danger'
export type InspectionOverall = 'conforme' | 'travaux_a_prevoir' | 'danger'
export interface InspectionItem {
  id: string
  intervention_id: string
  category: InspectionCategory
  action: InspectionAction
  poles: string | null
  rating_a: number | null
  sensitivity_ma: number | null
  curve: string | null
  diff_type: string | null
  spec: string | null
  location: string | null
  quantity: number
  urgency: InspectionUrgency
  notes: string | null
  photo: string | null
  created_by: string | null
  created_at: string
}
export interface InspectionReport {
  intervention_id: string
  overall: InspectionOverall | null
  observations: string | null
  submitted_at: string | null
  submitted_by: string | null
  validated_at: string | null
  validated_by: string | null
  correction_note: string | null
  correction_at: string | null
  labor_cost: number | null
  labor_notes: string | null
}
