-- trump_crypto.db schema

CREATE TABLE nodes (
    id               TEXT PRIMARY KEY,
    label            TEXT,
    type             TEXT,        -- "person", "business", "intermediary", "external", "group", "generic-group", "product", "unknown"
    parent           TEXT REFERENCES nodes(id),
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
    read_more        TEXT         -- markdown, shown above sources in panel
);

CREATE TABLE edges (
    id              TEXT PRIMARY KEY,  -- convention: sourceid-targetid[-n]
    source          TEXT NOT NULL REFERENCES nodes(id),
    target          TEXT NOT NULL REFERENCES nodes(id),
    label           TEXT,
    label_to        TEXT,              -- label shown from source's perspective
    label_from      TEXT,              -- label shown from target's perspective
    description     TEXT,              -- markdown
    directionality  TEXT DEFAULT 'forward',  -- "forward", "bidirectional", "none"
    date_start      TEXT,              -- ISO 8601, nullable
    date_end        TEXT,              -- nullable
    date_note       TEXT,              -- e.g. "announced", "approximately"
    label_x         REAL,              -- explicit label position (SVG coords)
    label_y         REAL,
    CHECK(directionality IN ('forward', 'none', 'bidirectional'))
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
    entity_type     TEXT,              -- "node" or "edge"
    entity_id       TEXT,              -- references nodes.id or edges.id
    context         TEXT,              -- why this citation is relevant here
    PRIMARY KEY (citation_id, entity_type, entity_id),
    CHECK(entity_type IN ('node', 'edge'))
);
