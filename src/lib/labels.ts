import type { BadgeVariant } from '@/components/ui/badge'
import type {
  ClientType, ContactRole, CreditStatus, FileKind, InstallationType, InvoiceStatus, PaymentMethod, PaymentStatus,
  Platform, QuoteStatus, QuoteType, RenewalKind, Role, SiteStatus, VaultCategory
} from './types'

type Meta = { label: string; variant: BadgeVariant }
export const entries = <K extends string, V>(o: Record<K, V>) => Object.entries(o) as [K, V][]

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Co-Gérant / Admin',
  integrateur: 'Intégrateur / Technicien Domotique',
  commercial: 'Commercial / Facturation',
  electricien: 'Électricien',
  technicien_reseau: 'Technicien Réseau & Vidéo'
}
export const CLIENT_TYPE_LABELS: Record<ClientType, string> = { particulier: 'Particulier', entreprise: 'Entreprise / Promoteur' }
export const CONTACT_ROLE_LABELS: Record<ContactRole, string> = {
  proprietaire: 'Propriétaire', architecte: 'Architecte', electricien: 'Électricien', gestionnaire: 'Gestionnaire / Syndic', autre: 'Autre'
}
export const INSTALLATION_LABELS: Record<InstallationType, string> = { residentiel: 'Résidentiel', tertiaire: 'Tertiaire / Immotique' }
export const SITE_STATUS: Record<SiteStatus, Meta> = {
  etude: { label: 'En Étude', variant: 'slate' },
  chantier: { label: 'En Chantier', variant: 'warning' },
  service: { label: 'En Service', variant: 'success' },
  maintenance: { label: 'En Service', variant: 'success' },   // ancien statut : le contrat est suivi dans les échéances
  archive: { label: 'Archivé', variant: 'secondary' }
}
/** Statuts proposés à la saisie (le contrat de maintenance se gère dans les échéances du site) */
export const SITE_STATUS_CHOICES = (Object.entries(SITE_STATUS) as [SiteStatus, Meta][]).filter(([k]) => k !== 'maintenance')
export const PLATFORM_LABELS: Record<Platform, string> = {
  loxone: 'Loxone', home_assistant: 'Home Assistant', tuya: 'Tuya / Smart Life', mixte: 'Domotique Mixte',
  wifi: 'Couverture Wi-Fi', gsm: 'Amplification GSM / 4G', videosurveillance: 'Vidéosurveillance', autre: 'Autre'
}
/** Libellé de toutes les solutions d'un site */
export const solutionsLabel = (s: { solutions?: Platform[] | null; platform: Platform }) => (s.solutions?.length ? s.solutions : [s.platform]).map((k) => PLATFORM_LABELS[k]).join(' · ')
/** Regroupement des solutions dans les listes de choix */
export const PLATFORM_GROUPS: { label: string; items: Platform[] }[] = [
  { label: 'Domotique', items: ['loxone', 'home_assistant', 'tuya', 'mixte'] },
  { label: 'Réseaux & Sécurité', items: ['wifi', 'gsm', 'videosurveillance'] },
  { label: 'Autre', items: ['autre'] }
]
/** Couleur de chaque plateforme (pastilles, répartition du tableau de bord) */
export const PLATFORM_COLORS: Record<Platform, string> = {
  loxone: '#69BE28', home_assistant: '#18BCF2', tuya: '#FF4800', mixte: '#00546E',
  wifi: '#7C5CFF', gsm: '#F5A524', videosurveillance: '#E5484D', autre: '#8FA8B0'
}
export const VAULT_CATEGORY_LABELS: Record<VaultCategory, string> = {
  loxone: 'Loxone', home_assistant: 'Home Assistant', tuya: 'Tuya / Smart Life', autre: 'Autre Écosystème',
  reseau: 'Réseau & Wi-Fi', video: 'Vidéosurveillance & Accès', energie: 'Énergie & CVC'
}
export const RENEWAL_LABELS: Record<RenewalKind, string> = {
  nabu_casa: 'Nabu Casa', dns: 'DNS / Loxone Cloud', maintenance: 'Contrat de Maintenance', licence: 'Licence', abonnement: 'Abonnement', autre: 'Autre'
}
export const FILE_KIND_LABELS: Record<FileKind, string> = {
  schema_electrique: 'Schéma Électrique', plan_implantation: 'Plan d’Implantation', sauvegarde_loxone: 'Sauvegarde .Loxone',
  snapshot_home_assistant: 'Snapshot Home Assistant (.tar)', pv_reception: 'PV de Réception', fiche_intervention: 'Fiche d’Intervention',
  photo: 'Photo', autre: 'Autre Document'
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
  especes: 'Espèces', mobile_money: 'Mobile Money', virement: 'Virement', cheque: 'Chèque', carte: 'Carte Bancaire'
}
export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  auth: 'Connexion', 'auth.users': 'Compte', profiles: 'Utilisateur', company_settings: 'Paramètres Société', company_assets: 'Cachet',
  clients: 'Client', client_contacts: 'Contact', sites: 'Site', site_renewals: 'Échéance', site_files: 'Fichier',
  vault_entries: 'Bloc d’Accès (Coffre-Fort)', catalog_items: 'Article', quotes: 'Devis / Proforma', invoices: 'Facture',
  credit_notes: 'Avoir', payments: 'Règlement'
}

// ---------------------------------------------------------------- Chantiers & interventions
import type { InterventionPriority, InterventionStatus, InterventionType, MaterialStatus } from './types'
export const INTERVENTION_TYPE_LABELS: Record<InterventionType, string> = {
  inspection: 'Inspection Électrique', releve_reseau: 'Relevé Réseau & Vidéo', installation: 'Nouvelle Installation', modification: 'Demande de Modification', maintenance: 'Maintenance', depannage: 'Dépannage', visite: 'Visite / Étude'
}
export const INTERVENTION_STATUS: Record<InterventionStatus, Meta> = {
  a_planifier: { label: 'À Planifier', variant: 'slate' },
  planifie: { label: 'Planifié', variant: 'info' },
  en_cours: { label: 'En Cours', variant: 'warning' },
  en_attente: { label: 'En Attente', variant: 'secondary' },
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
  a_prevoir: { label: 'À Prévoir', variant: 'danger' },
  commande: { label: 'Commandé', variant: 'warning' },
  en_stock: { label: 'En Stock', variant: 'info' },
  sur_site: { label: 'Sur Site', variant: 'success' }
}

// ---------------------------------------------------------------- Inspections électriques
import type { InspectionAction, InspectionCategory, InspectionOverall, InspectionUrgency } from './types'
export const INSPECTION_CATEGORY_LABELS: Record<InspectionCategory, string> = {
  disjoncteur: 'Disjoncteur', differentiel: 'Disjoncteur / Interrupteur Différentiel', dpn: 'DPN (Phase + Neutre)',
  interrupteur: 'Interrupteur', prise: 'Prise de Courant', alim_camera: 'Alimentation Caméra Wi-Fi',
  cablage: 'Câblage / Ligne', tableau: 'Tableau Électrique',
  cable_reseau: 'Câble Réseau', prise_rj45: 'Prise / Connecteur RJ45', camera: 'Caméra', switch: 'Switch',
  point_acces: 'Point d’Accès Wi-Fi', nvr: 'Enregistreur (NVR)', baie: 'Baie / Brassage', autre: 'Autre'
}
/** Prestataires de terrain et leurs métiers */
export const FIELD_ROLES: Role[] = ['electricien', 'technicien_reseau']
export const ELECTRIC_CATEGORIES: InspectionCategory[] = ['disjoncteur', 'differentiel', 'dpn', 'interrupteur', 'prise', 'alim_camera', 'cablage', 'tableau', 'autre']
export const NETWORK_CATEGORIES: InspectionCategory[] = ['cable_reseau', 'prise_rj45', 'camera', 'switch', 'point_acces', 'nvr', 'baie', 'alim_camera', 'autre']
export const INSPECTION_ACTION_LABELS: Record<InspectionAction, string> = {
  remplacer: 'À Remplacer', creer: 'À Créer / Ajouter', reparer: 'À Réparer', controler: 'À Contrôler'
}
export const INSPECTION_URGENCY: Record<InspectionUrgency, Meta> = {
  normale: { label: 'Normale', variant: 'slate' },
  prioritaire: { label: 'Prioritaire', variant: 'warning' },
  danger: { label: 'Danger', variant: 'danger' }
}
export const INSPECTION_OVERALL: Record<InspectionOverall, Meta> = {
  conforme: { label: 'Installation Conforme', variant: 'success' },
  travaux_a_prevoir: { label: 'Travaux à Prévoir', variant: 'warning' },
  danger: { label: 'Danger : Intervention Urgente', variant: 'danger' }
}
