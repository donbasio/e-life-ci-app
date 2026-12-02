import type { BadgeVariant } from '@/components/ui/badge'
import type {
  ClientType, ContactRole, CreditStatus, FileKind, InstallationType, InvoiceStatus, PaymentMethod, PaymentStatus,
  Platform, QuoteStatus, QuoteType, RenewalKind, Role, SiteStatus, VaultCategory
} from './types'

type Meta = { label: string; variant: BadgeVariant }
export const entries = <K extends string, V>(o: Record<K, V>) => Object.entries(o) as [K, V][]

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Co-Gérant / Admin',
  integrateur: 'Intégrateur / Technicien domotique',
  commercial: 'Commercial / Facturation',
  electricien: 'Électricien',
  technicien_reseau: 'Technicien réseau & vidéo'
}
export const CLIENT_TYPE_LABELS: Record<ClientType, string> = { particulier: 'Particulier', entreprise: 'Entreprise / Promoteur' }
export const CONTACT_ROLE_LABELS: Record<ContactRole, string> = {
  proprietaire: 'Propriétaire', architecte: 'Architecte', electricien: 'Électricien', gestionnaire: 'Gestionnaire / syndic', autre: 'Autre'
}
export const INSTALLATION_LABELS: Record<InstallationType, string> = { residentiel: 'Résidentiel', tertiaire: 'Tertiaire / Immotique' }
export const SITE_STATUS: Record<SiteStatus, Meta> = {
  etude: { label: 'En étude', variant: 'slate' },
  chantier: { label: 'En chantier', variant: 'warning' },
  service: { label: 'En service', variant: 'success' },
  maintenance: { label: 'En service', variant: 'success' },   // ancien statut : le contrat est suivi dans les échéances
  archive: { label: 'Archivé', variant: 'secondary' }
}
/** Statuts proposés à la saisie (le contrat de maintenance se gère dans les échéances du site) */
export const SITE_STATUS_CHOICES = (Object.entries(SITE_STATUS) as [SiteStatus, Meta][]).filter(([k]) => k !== 'maintenance')
export const PLATFORM_LABELS: Record<Platform, string> = {
  loxone: 'Loxone', home_assistant: 'Home Assistant', tuya: 'Tuya / Smart Life', mixte: 'Domotique mixte',
  wifi: 'Couverture Wi-Fi', gsm: 'Amplification GSM / 4G', videosurveillance: 'Vidéosurveillance', autre: 'Autre'
}
/** Libellé de toutes les solutions d'un site */
export const solutionsLabel = (s: { solutions?: Platform[] | null; platform: Platform }) => (s.solutions?.length ? s.solutions : [s.platform]).map((k) => PLATFORM_LABELS[k]).join(' · ')
/** Regroupement des solutions dans les listes de choix */
export const PLATFORM_GROUPS: { label: string; items: Platform[] }[] = [
  { label: 'Domotique', items: ['loxone', 'home_assistant', 'tuya', 'mixte'] },
  { label: 'Réseaux & sécurité', items: ['wifi', 'gsm', 'videosurveillance'] },
  { label: 'Autre', items: ['autre'] }
]
/** Couleur de chaque plateforme (pastilles, répartition du tableau de bord) */
export const PLATFORM_COLORS: Record<Platform, string> = {
  loxone: '#69BE28', home_assistant: '#18BCF2', tuya: '#FF4800', mixte: '#00546E',
  wifi: '#7C5CFF', gsm: '#F5A524', videosurveillance: '#E5484D', autre: '#8FA8B0'
}
export const VAULT_CATEGORY_LABELS: Record<VaultCategory, string> = {
  loxone: 'Loxone', home_assistant: 'Home Assistant', tuya: 'Tuya / Smart Life', autre: 'Autre écosystème',
  reseau: 'Réseau & Wi-Fi', video: 'Vidéosurveillance & accès', energie: 'Énergie & CVC'
}
export const RENEWAL_LABELS: Record<RenewalKind, string> = {
  nabu_casa: 'Nabu Casa', dns: 'DNS / Loxone Cloud', maintenance: 'Contrat de maintenance', licence: 'Licence', abonnement: 'Abonnement', autre: 'Autre'
}
export const FILE_KIND_LABELS: Record<FileKind, string> = {
  schema_electrique: 'Schéma électrique', plan_implantation: 'Plan d’implantation', sauvegarde_loxone: 'Sauvegarde .Loxone',
  snapshot_home_assistant: 'Snapshot Home Assistant (.tar)', pv_reception: 'PV de réception', fiche_intervention: 'Fiche d’intervention',
  photo: 'Photo', autre: 'Autre document'
}
/** Fichiers contenant des identifiants : réservés au coffre-fort */
export const SENSITIVE_FILE_KINDS: FileKind[] = ['sauvegarde_loxone', 'snapshot_home_assistant']

export const QUOTE_TYPE_LABELS: Record<QuoteType, string> = { proforma: 'Proforma', devis: 'Devis' }
export const QUOTE_STATUS: Record<QuoteStatus, Meta> = {
  brouillon: { label: 'Brouillon', variant: 'slate' }, envoye: { label: 'Envoyé', variant: 'info' },
  accepte: { label: 'Accepté', variant: 'success' }, refuse: { label: 'Refusé', variant: 'danger' },
  expire: { label: 'Expiré', variant: 'secondary' }, converti: { label: 'Facturé', variant: 'violet' }
}
export const INVOICE_STATUS: Record<InvoiceStatus, Meta> = {
  brouillon: { label: 'Brouillon', variant: 'slate' }, emise: { label: 'Émise', variant: 'info' }, annulee: { label: 'Annulée', variant: 'secondary' }
}
export const CREDIT_STATUS: Record<CreditStatus, Meta> = {
  brouillon: { label: 'Brouillon', variant: 'slate' }, emis: { label: 'Émis', variant: 'violet' }, annule: { label: 'Annulé', variant: 'secondary' }
}
export const PAYMENT_STATUS: Record<PaymentStatus, Meta> = {
  impaye: { label: 'Impayée', variant: 'danger' }, partiel: { label: 'Partielle', variant: 'warning' }, paye: { label: 'Soldée', variant: 'success' }
}
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  especes: 'Espèces', mobile_money: 'Mobile Money', virement: 'Virement', cheque: 'Chèque', carte: 'Carte bancaire'
}
export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  auth: 'Connexion', 'auth.users': 'Compte', profiles: 'Utilisateur', company_settings: 'Paramètres société', company_assets: 'Cachet',
  clients: 'Client', client_contacts: 'Contact', sites: 'Site', site_renewals: 'Échéance', site_files: 'Fichier',
  vault_entries: 'Bloc d’accès (coffre-fort)', catalog_items: 'Article', quotes: 'Devis / proforma', invoices: 'Facture',
  credit_notes: 'Avoir', payments: 'Règlement'
}

// ---------------------------------------------------------------- Chantiers & interventions
import type { InterventionPriority, InterventionStatus, InterventionType, MaterialStatus } from './types'
export const INTERVENTION_TYPE_LABELS: Record<InterventionType, string> = {
  inspection: 'Inspection électrique', releve_reseau: 'Relevé réseau & vidéo', installation: 'Nouvelle installation', modification: 'Demande de modification', maintenance: 'Maintenance', depannage: 'Dépannage', visite: 'Visite / étude'
}
export const INTERVENTION_STATUS: Record<InterventionStatus, Meta> = {
  a_planifier: { label: 'À planifier', variant: 'slate' },
  planifie: { label: 'Planifié', variant: 'info' },
  en_cours: { label: 'En cours', variant: 'warning' },
  en_attente: { label: 'En attente', variant: 'secondary' },
  termine: { label: 'Terminé', variant: 'success' },
  annule: { label: 'Annulé', variant: 'outline' }
}
export const PRIORITY_META: Record<InterventionPriority, Meta> = {
  basse: { label: 'Basse', variant: 'outline' },
  normale: { label: 'Normale', variant: 'slate' },
  haute: { label: 'Haute', variant: 'warning' },
  urgente: { label: 'Urgente', variant: 'danger' }
}
export const MATERIAL_STATUS: Record<MaterialStatus, Meta> = {
  a_prevoir: { label: 'À prévoir', variant: 'danger' },
  commande: { label: 'Commandé', variant: 'warning' },
  en_stock: { label: 'En stock', variant: 'info' },
  sur_site: { label: 'Sur site', variant: 'success' }
}

// ---------------------------------------------------------------- Inspections électriques
import type { InspectionAction, InspectionCategory, InspectionOverall, InspectionUrgency } from './types'
export const INSPECTION_CATEGORY_LABELS: Record<InspectionCategory, string> = {
  disjoncteur: 'Disjoncteur', differentiel: 'Disjoncteur / interrupteur différentiel', dpn: 'DPN (phase + neutre)',
  interrupteur: 'Interrupteur', prise: 'Prise de courant', alim_camera: 'Alimentation caméra Wi-Fi',
  cablage: 'Câblage / ligne', tableau: 'Tableau électrique',
  cable_reseau: 'Câble réseau', prise_rj45: 'Prise / connecteur RJ45', camera: 'Caméra', switch: 'Switch',
  point_acces: 'Point d’accès Wi-Fi', nvr: 'Enregistreur (NVR)', baie: 'Baie / brassage', autre: 'Autre'
}
/** Prestataires de terrain et leurs métiers */
export const FIELD_ROLES: Role[] = ['electricien', 'technicien_reseau']
export const ELECTRIC_CATEGORIES: InspectionCategory[] = ['disjoncteur', 'differentiel', 'dpn', 'interrupteur', 'prise', 'alim_camera', 'cablage', 'tableau', 'autre']
export const NETWORK_CATEGORIES: InspectionCategory[] = ['cable_reseau', 'prise_rj45', 'camera', 'switch', 'point_acces', 'nvr', 'baie', 'alim_camera', 'autre']
export const INSPECTION_ACTION_LABELS: Record<InspectionAction, string> = {
  remplacer: 'À remplacer', creer: 'À créer / ajouter', reparer: 'À réparer', controler: 'À contrôler'
}
export const INSPECTION_URGENCY: Record<InspectionUrgency, Meta> = {
  normale: { label: 'Normale', variant: 'slate' },
  prioritaire: { label: 'Prioritaire', variant: 'warning' },
  danger: { label: 'Danger', variant: 'danger' }
}
export const INSPECTION_OVERALL: Record<InspectionOverall, Meta> = {
  conforme: { label: 'Installation conforme', variant: 'success' },
  travaux_a_prevoir: { label: 'Travaux à prévoir', variant: 'warning' },
  danger: { label: 'Danger : intervention urgente', variant: 'danger' }
}
