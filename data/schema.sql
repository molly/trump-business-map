-- trump_crypto.db schema

CREATE TABLE nodes (
    id               TEXT PRIMARY KEY,
    label            TEXT,
    type             TEXT,        -- "person", "business", "intermediary", "group", "generic-group"
    parent           TEXT REFERENCES nodes(id),
    description      TEXT,        -- markdown
    url              TEXT,
    image_path       TEXT,
    image_credit     TEXT,
    image_credit_url TEXT,
    image_license    TEXT,
    date_founded     TEXT,        -- ISO 8601, nullable
    date_dissolved   TEXT,        -- nullable
    notes            TEXT
);

CREATE TABLE edges (
    id              TEXT PRIMARY KEY,  -- convention: sourceid-targetid[-n]
    source          TEXT REFERENCES nodes(id),
    target          TEXT REFERENCES nodes(id),
    label           TEXT,
    description     TEXT,              -- markdown
    directionality  TEXT DEFAULT 'forward',  -- "forward", "bidirectional", "none"
    date_start      TEXT,              -- ISO 8601, nullable
    date_end        TEXT,              -- nullable
    date_note       TEXT,              -- e.g. "announced", "approximately"
    notes           TEXT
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
    notes           TEXT
);

CREATE TABLE entity_citations (
    citation_id     TEXT REFERENCES citations(id),
    entity_type     TEXT,              -- "node" or "edge"
    entity_id       TEXT,              -- references nodes.id or edges.id
    context         TEXT,              -- why this citation is relevant here
    PRIMARY KEY (citation_id, entity_type, entity_id)
);
