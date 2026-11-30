# E-LIFE Côte d'Ivoire — application de gestion

Application web autonome (installable en **PWA** sur PC et mobile) pour E-LIFE Côte d'Ivoire :
domotique, smart home et immotique (Loxone Silver Partner, Home Assistant, Tuya / Smart Life,
réseau, vidéosurveillance, énergie). Interface 100 % en français, montants TTC en FCFA (XOF).

## Stack

| Couche | Choix |
|---|---|
| Front | React 19, TypeScript, Vite, Tailwind CSS 4, composants shadcn/ui (Radix), icônes Lucide |
| PWA | `vite-plugin-pwa` (manifeste, service worker, mise à jour automatique ; les données ne sont jamais mises en cache) |
| Données | Supabase « E-LIFE APP » : PostgreSQL + RLS, Auth (inscriptions désactivées), Storage, Edge Function `admin-users` |
| Coffre-fort | `pgcrypto` (AES-256) ; clé générée dans **Supabase Vault**, jamais exposée ; déchiffrement par RPC journalisée |
| PDF | `@react-pdf/renderer` (chargé à la demande) : proforma, devis, facture, avoir — montant en lettres, échéancier, cachet |

## Rôles

| Rôle | Accès |
|---|---|
| Co-Gérant / Admin | Tout : comptes, coffre-fort, journaux, finances, paramètres |
| Intégrateur / Technicien domotique | Clients, sites, fiches techniques, fichiers ; **coffre-fort seulement si autorisé** par le Co-Gérant ; pas de facturation |
| Commercial / Facturation | Clients, sites, catalogue, proformas, devis, factures, règlements ; **jamais le coffre-fort** ni les sauvegardes de configuration |

## Modules (V1)

- **Tableau de bord** : CA du mois, encaissements, reste dû, devis en attente, sites actifs par plateforme, renouvellements à 30 jours (Nabu Casa, DNS, maintenance), derniers accès consultés.
- **Clients & sites** : particuliers / entreprises (NCC), contacts multiples (propriétaire, architecte, électricien…), sites multiples par client avec type, plateforme, statut, mise en service, échéances.
- **Coffre-fort multi-plateformes** : blocs d'accès extensibles par site (Loxone, Home Assistant, Tuya, autres écosystèmes, réseau & Wi-Fi, vidéosurveillance, énergie & CVC), modèles de champs pré-remplis, secrets masqués, **Révéler 15 s** puis re-masquage, **Copier** en 1 clic, chaque consultation journalisée (utilisateur, date, site). Recherche globale (Ctrl K) par client, site, plateforme, email, n° de série, IP.
- **Fichiers de site** (Storage `sites`) : schémas électriques, plans, sauvegardes `.Loxone`, snapshots HA (réservés au coffre-fort), PV de réception, fiches d'intervention.
- **Commercial** : catalogue pré-rempli, Proforma / Devis → Facture → Avoir en 1 clic, échéancier d'acomptes (50 / 30 / 20 par défaut), règlements partiels, factures figées à l'émission, avoir émis par le Co-Gérant.
- **Administration** : utilisateurs, journal d'audit (connexions, modifications, émissions) et journal des accès au coffre-fort, paramètres société et cachet.

Numérotation : `PRF-`, `DEV-` (à la création), `FAC-`, `AV-` (à l'émission) + année + compteur.

## Commandes

```bash
npm install
npm run dev        # http://localhost:5190
npm run build      # typecheck + build → dist/
npm test           # calculs FCFA, montants en lettres, échéancier, génération PDF
npm run test:db    # migrations + scénario métier sous RLS sur PostgreSQL local
```

## Déploiement (LWS, sous-domaine `app.e-life.ci`)

1. `npm run build`
2. Déposer **tout le contenu de `dist/`** (y compris le fichier caché `.htaccess`) à la racine du sous-domaine.
3. Supabase → Authentication → URL Configuration : Site URL `https://app.e-life.ci`.

Le `.htaccess` force le HTTPS, renvoie toutes les URL vers `index.html` (redirection SPA) et ajoute les en-têtes de sécurité.

## Base de données

Migrations dans `supabase/migrations/` (noms = versions du projet distant `tpfuiebqlitelvmhpaqv`).
La clé `.env` est la clé **publishable** (publique). Ne jamais y mettre la clé `service_role`.
