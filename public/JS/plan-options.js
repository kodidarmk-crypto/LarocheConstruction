window.LAROCHE_PLAN_OPTIONS = {
  surfaces: [
    { value: 'under-100', label: 'Moins de 100 m²' },
    { value: '100-200', label: '100 à 200 m²' },
    { value: '200-300', label: '200 à 300 m²' },
    { value: 'over-300', label: '300 m² ou plus' }
  ],
  // Catalogue filters (page « Trouver un plan »). The project quiz in
  // JS/project.js keeps using the type groups below (with costs) to build
  // its estimate; only the fields listed in catalogueGroups are shown as
  // catalogue filters.
  catalogueGroups: {
    residential: [
      { name: 'bedrooms', label: 'Nombre de chambres', options: [
        { value: '1-2', label: '1 à 2 chambres' },
        { value: '3', label: '3 chambres' },
        { value: '4-plus', label: '4 chambres ou plus' }
      ] },
      { name: 'bathrooms', label: 'Nombre de douches / toilettes', options: [
        { value: '1-2', label: '1 à 2' },
        { value: '3', label: '3' },
        { value: '4-plus', label: '4 ou plus' }
      ] }
    ],
    commercial: [
      { name: 'activity', label: 'Type d’activité', options: [
        { value: 'office', label: 'Bureaux' },
        { value: 'retail', label: 'Commerce / boutique' },
        { value: 'hospitality', label: 'Restaurant / hôtellerie' }
      ] },
      { name: 'commercial-levels', label: 'Nombre de niveaux', options: [
        { value: 'one', label: 'Un niveau' },
        { value: 'two', label: 'Deux niveaux' },
        { value: 'multi', label: 'Trois niveaux ou plus' }
      ] }
    ],
    industrial: [
      { name: 'industrial-use', label: 'Type de bâtiment', options: [
        { value: 'warehouse', label: 'Entrepôt / stockage' },
        { value: 'workshop', label: 'Atelier / production' },
        { value: 'technical', label: 'Bâtiment technique' }
      ] },
      { name: 'industrial-levels', label: 'Organisation', options: [
        { value: 'single', label: 'Plain-pied' },
        { value: 'mixed', label: 'Niveaux ou mezzanine' }
      ] }
    ],
    civil: [
      { name: 'civil-work', label: 'Type d’ouvrage', options: [
        { value: 'foundation', label: 'Fondations / terrassement' },
        { value: 'road', label: 'Route / voirie' },
        { value: 'network', label: 'Réseaux / assainissement' }
      ] },
      { name: 'civil-terrain', label: 'Nature du terrain', options: [
        { value: 'accessible', label: 'Terrain accessible' },
        { value: 'difficult', label: 'Terrain difficile' }
      ] }
    ]
  },
  common: [],
  types: {
    residential: {
      label: 'Construction résidentielle',
      groups: [
        { name: 'bedrooms', label: 'Nombre de chambres', options: [
          { value: '1-2', label: '1 à 2 chambres', cost: 0 },
          { value: '3', label: '3 chambres', cost: 2000000 },
          { value: '4-plus', label: '4 chambres ou plus', cost: 5000000 }
        ] },
        { name: 'bathrooms', label: 'Nombre de douches / toilettes', options: [
          { value: '1-2', label: '1 à 2', cost: 0 },
          { value: '3', label: '3', cost: 1500000 },
          { value: '4-plus', label: '4 ou plus', cost: 3000000 }
        ] },
        { name: 'main-room', label: 'Pièce principale', options: [
          { value: 'living', label: 'Séjour / salon', cost: 0 },
          { value: 'living-dining', label: 'Séjour et salle à manger', cost: 1500000 },
          { value: 'open-plan', label: 'Grande pièce ouverte', cost: 3000000 }
        ] }
      ]
    },
    commercial: {
      label: 'Construction commerciale',
      groups: [
        { name: 'activity', label: 'Type d’activité', options: [
          { value: 'office', label: 'Bureaux', cost: 0 },
          { value: 'retail', label: 'Commerce / boutique', cost: 2500000 },
          { value: 'hospitality', label: 'Restaurant / hôtellerie', cost: 5000000 }
        ] },
        { name: 'commercial-levels', label: 'Nombre de niveaux', options: [
          { value: 'one', label: 'Un niveau', cost: 0 },
          { value: 'two', label: 'Deux niveaux', cost: 4000000 },
          { value: 'multi', label: 'Trois niveaux ou plus', cost: 9000000 }
        ] },
        { name: 'parking', label: 'Stationnement', options: [
          { value: 'none', label: 'Sans parking dédié', cost: 0 },
          { value: 'standard', label: 'Parking standard', cost: 1500000 },
          { value: 'large', label: 'Parking important', cost: 4000000 }
        ] }
      ]
    },
    industrial: {
      label: 'Construction industrielle',
      groups: [
        { name: 'industrial-use', label: 'Type de bâtiment', options: [
          { value: 'warehouse', label: 'Entrepôt / stockage', cost: 0 },
          { value: 'workshop', label: 'Atelier / production', cost: 6000000 },
          { value: 'technical', label: 'Bâtiment technique', cost: 10000000 }
        ] },
        { name: 'industrial-levels', label: 'Organisation', options: [
          { value: 'single', label: 'Plain-pied', cost: 0 },
          { value: 'mixed', label: 'Niveaux ou mezzanine', cost: 7000000 }
        ] },
        { name: 'industrial-constraint', label: 'Contrainte principale', options: [
          { value: 'structure', label: 'Structure et portée', cost: 3000000 },
          { value: 'logistics', label: 'Flux et logistique', cost: 5000000 },
          { value: 'security', label: 'Sécurité et normes', cost: 6000000 }
        ] }
      ]
    },
    renovation: {
      label: 'Rénovation',
      groups: [
        { name: 'renovation-building', label: 'Bâtiment à rénover', options: [
          { value: 'house', label: 'Maison / villa', cost: 0 },
          { value: 'apartment', label: 'Appartement', cost: 1500000 },
          { value: 'commercial-building', label: 'Local commercial', cost: 3500000 }
        ] },
        { name: 'renovation-scope', label: 'Nature des travaux', options: [
          { value: 'interior', label: 'Intérieur uniquement', cost: 0 },
          { value: 'complete', label: 'Intérieur et extérieur', cost: 5000000 },
          { value: 'extension', label: 'Extension ou redistribution', cost: 9000000 }
        ] },
        { name: 'renovation-state', label: 'État du bâtiment', options: [
          { value: 'light', label: 'Rénovation légère', cost: 0 },
          { value: 'heavy', label: 'Rénovation lourde', cost: 7000000 }
        ] }
      ]
    },
    civil: {
      label: 'Génie civil',
      groups: [
        { name: 'civil-work', label: 'Type d’ouvrage', options: [
          { value: 'foundation', label: 'Fondations / terrassement', cost: 0 },
          { value: 'road', label: 'Route / voirie', cost: 7000000 },
          { value: 'network', label: 'Réseaux / assainissement', cost: 5000000 }
        ] },
        { name: 'civil-terrain', label: 'Nature du terrain', options: [
          { value: 'accessible', label: 'Terrain accessible', cost: 0 },
          { value: 'difficult', label: 'Terrain difficile', cost: 6000000 }
        ] },
        { name: 'civil-scale', label: 'Échelle du projet', options: [
          { value: 'local', label: 'Projet local', cost: 0 },
          { value: 'large', label: 'Projet d’envergure', cost: 10000000 }
        ] }
      ]
    },
    management: {
      label: 'Gestion de projet',
      groups: [
        { name: 'management-mission', label: 'Mission principale', options: [
          { value: 'planning', label: 'Planification et budget', cost: 0 },
          { value: 'coordination', label: 'Coordination des équipes', cost: 2500000 },
          { value: 'complete', label: 'Pilotage complet', cost: 5000000 }
        ] },
        { name: 'management-phase', label: 'État d’avancement', options: [
          { value: 'idea', label: 'Projet au stade de l’idée', cost: 0 },
          { value: 'studies', label: 'Études déjà engagées', cost: 1500000 },
          { value: 'construction', label: 'Travaux en cours', cost: 3000000 }
        ] }
      ]
    }
  }
};
