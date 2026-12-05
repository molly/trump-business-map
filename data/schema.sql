-- trump_crypto.db schema

CREATE TABLE nodes (
    id               TEXT PRIMARY KEY,
    label            TEXT,
    type             TEXT,        -- "person", "business", "intermediary", "external", "group", "generic-group", "product", "unknown"
    description      TEXT,        -- markdown
    url              TEXT,
    image_path       TEXT,
    image_credit     TEXT,
    image_credit_url TEXT,
    image_license    TEXT,
    date_start       TEXT,        -- ISO 8601, nullable
    date_end         TEXT,        -- nullable
    date_note        TEXT,        -- e.g. "Founded", "Registered"
    notes            TEXT,
    read_more        TEXT,        -- markdown, shown above sources in panel
    hide_label       INTEGER DEFAULT 0,
    label_x          REAL,        -- explicit label position (SVG coords), nullable
    label_y          REAL
);

-- Group membership. A node may belong to several group nodes; it appears in each
-- group's leaf expansion and inherits every ancestor group's edges (SidePanel).
-- Replaces the old nodes.parent column; assembled into node.parents[] by prepare_data.py.
CREATE TABLE node_parents (
    node_id   TEXT NOT NULL REFERENCES nodes(id),
    parent_id TEXT NOT NULL REFERENCES nodes(id),
    PRIMARY KEY (node_id, parent_id)
);

CREATE TABLE edges (
    id              TEXT PRIMARY KEY,  -- convention: sourceid-targetid[-n]
    source          TEXT NOT NULL REFERENCES nodes(id),
    -- Normally a node id. When target_type = 'edge', target is an edge id: a
    -- relationship pointing at another relationship (drawn in base.svg as a path
    -- landing on that edge; SidePanel renders the far end as a named relationship).
    target          TEXT NOT NULL,
    target_type     TEXT NOT NULL DEFAULT 'node',  -- "node" or "edge"
    target_label    TEXT,              -- sidebar text for the far end when target_type='edge'
    label           TEXT,
    label_to        TEXT,              -- label shown from source's perspective
    label_from      TEXT,              -- label shown from target's perspective
    description     TEXT,              -- markdown
    read_more       TEXT,              -- markdown, shown below description in panel
    directionality  TEXT DEFAULT 'forward',  -- "forward", "bidirectional", "none"
    date_start      TEXT,              -- ISO 8601, nullable
    date_end        TEXT,              -- nullable
    date_note       TEXT,              -- e.g. "announced", "approximately"
    label_x         REAL,              -- explicit label position (SVG coords)
    label_y         REAL,
    CHECK(directionality IN ('forward', 'none', 'bidirectional')),
    CHECK(target_type IN ('node', 'edge'))
);

CREATE TABLE citations (
    id              TEXT PRIMARY KEY,
    url             TEXT,
    title           TEXT,
    author          TEXT,
    work            TEXT,              -- publication, e.g. "New York Times"
    publisher       TEXT,              -- organization, e.g. "SEC"
    date_published  TEXT,              -- ISO 8601, nullable
    quote           TEXT,
    notes           TEXT,
    date_accessed   TEXT,              -- ISO 8601, nullable
    archive_url     TEXT,
    archive_date    TEXT               -- ISO 8601, nullable
);

CREATE TABLE entity_citations (
    citation_id     TEXT REFERENCES citations(id),
    entity_type     TEXT,              -- "node", "edge", or "income"
    entity_id       TEXT,              -- references nodes.id, edges.id, or income_items.id
    quote           TEXT,              -- use-specific quote, overrides citation.quote
    PRIMARY KEY (citation_id, entity_type, entity_id),
    CHECK(entity_type IN ('node', 'edge', 'income'))
);

-- Financial-disclosure income draped onto the map. A different *kind* of fact
-- than the structure: a measured amount at one date, reported *to the filer*
-- (not the entities' own revenue). Rendered off-palette (charcoal) and always
-- stamped with an "as of" date so a snapshot isn't misread as an ongoing flow.
CREATE TABLE income_snapshots (
    id              TEXT PRIMARY KEY,
    filer_id        TEXT REFERENCES nodes(id),  -- who received the income
    title           TEXT,              -- e.g. "Income to the filer"
    doc_label       TEXT,              -- e.g. "2025 financial disclosure · covering FY 2024"
    as_of           TEXT,              -- stamp text, e.g. "Jun 2025 disclosure"
    caveat          TEXT               -- footnote shown under the ledger
);

-- A node may have several income_items (multiple line items); the ledger lists
-- them and shows a per-node sum, and that sum is what the map badge displays.
-- Amounts are full USD. Disclosures often report brackets, so a figure is a
-- [amount_low, amount_high] range; an exact figure sets amount_high NULL (or
-- equal to amount_low). Sums add lows and highs independently, so any range
-- carries through to the node/total sum.
-- Each item renders on exactly one target: a node_id (the source entity) OR an
-- edge_id (when the money rode a specific relationship, e.g. a license agreement
-- between two entities). Set exactly one of node_id / edge_id.
CREATE TABLE income_items (
    id              TEXT PRIMARY KEY,
    snapshot_id     TEXT REFERENCES income_snapshots(id),
    node_id         TEXT REFERENCES nodes(id),  -- render on this node (else NULL)
    edge_id         TEXT REFERENCES edges(id),  -- render on this edge (else NULL)
    amount_low      REAL,              -- full USD; low bound (or the exact amount)
    amount_high     REAL,              -- full USD; high bound of a range, else NULL
    amount_label    TEXT,              -- optional display override, else formatted from amounts
    source_label    TEXT,              -- e.g. "WLFI token sales"
    badge_label     TEXT,              -- short second line shown under the amount on the map badge
    sort_order      INTEGER,
    CHECK ((node_id IS NULL) <> (edge_id IS NULL))
);
