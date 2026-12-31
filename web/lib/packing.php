<?php
declare(strict_types=1);

function packingId(mixed $value): string
{
    if (!is_string($value) || !preg_match('/\A[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\z/', $value)) {
        throw new RequestError('Eintrag nicht gefunden.', 404);
    }
    return $value;
}

function newPackingId(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 15) | 64);
    $bytes[8] = chr((ord($bytes[8]) & 63) | 128);
    return vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(bin2hex($bytes), 4));
}

function packingName(mixed $value, string $where = 'Name'): string
{
    if (!is_string($value) || !preg_match('/\A[^\p{Cc}]{1,255}\z/u', $value) || !preg_match('/\S/u', $value)) {
        throw new RequestError("$where: Erwartet wird ein Name mit 1 bis 255 Zeichen ohne Steuerzeichen.", 422);
    }
    return $value;
}

function packingNote(mixed $value, string $where = 'Notiz'): string
{
    if (!is_string($value) || strlen($value) > 65535 || !preg_match('//u', $value) || str_contains($value, "\0")) {
        throw new RequestError("$where: Erwartet wird gültiger UTF-8-Text mit höchstens 65.535 Bytes.", 422);
    }
    return $value;
}

function packingQuantity(mixed $value, string $where = 'Menge'): int
{
    if (!is_int($value) || $value < 1 || $value > 4294967295) {
        throw new RequestError("$where: Erwartet wird eine ganze Zahl zwischen 1 und 4.294.967.295.", 422);
    }
    return $value;
}

function packingBoolean(mixed $value, string $where = 'Packstatus'): bool
{
    if (!is_bool($value)) {
        throw new RequestError("$where: Erwartet wird wahr oder falsch.", 422);
    }
    return $value;
}

final class PackingDuplicate extends RuntimeException
{
    public function __construct(public readonly array $matches)
    {
        parent::__construct('Ein Artikel mit diesem Namen ist bereits in der Liste vorhanden.');
    }
}

final class PackingStore
{
    public function __construct(private PDO $db, private int $owner) {}

    public function summaries(): array
    {
        $rows = query($this->db, 'SELECT l.id, l.name, l.revision, COUNT(i.id) AS total, COALESCE(SUM(i.packed), 0) AS packed
            FROM packing_lists l LEFT JOIN categories c ON c.list_id = l.id LEFT JOIN items i ON i.category_id = c.id
            WHERE l.owner_id = ? GROUP BY l.id, l.name, l.revision, l.sort_order ORDER BY l.sort_order, l.id', [$this->owner]);
        return $rows->fetchAll();
    }

    private function listRow(mixed $id): array
    {
        $row = query($this->db, 'SELECT id, name, revision FROM packing_lists WHERE id = ? AND owner_id = ?',
            [packingId($id), $this->owner])->fetch();
        if (!$row) {
            throw new RequestError('Liste nicht gefunden.', 404);
        }
        return $row;
    }

    private function category(string $listId, mixed $id): string
    {
        $id = packingId($id);
        if (!query($this->db, 'SELECT 1 FROM categories WHERE id = ? AND list_id = ?', [$id, $listId])->fetchColumn()) {
            throw new RequestError('Gruppe nicht gefunden.', 404);
        }
        return $id;
    }

    private function itemRow(string $listId, mixed $id): array
    {
        $id = packingId($id);
        $row = query($this->db, 'SELECT i.id, i.category_id, i.name, i.quantity, i.note, c.name AS category
            FROM items i JOIN categories c ON c.id = i.category_id WHERE i.id = ? AND c.list_id = ?', [$id, $listId])->fetch();
        if (!$row) {
            throw new RequestError('Artikel nicht gefunden.', 404);
        }
        return $row;
    }

    private function item(string $listId, mixed $id): string
    {
        return $this->itemRow($listId, $id)['id'];
    }

    public function details(mixed $id): array
    {
        return $this->listDetails($this->listRow($id));
    }

    public function detailsSince(mixed $id, string $revision): ?array
    {
        $list = $this->listRow($id);
        return (string) $list['revision'] === $revision ? null : $this->listDetails($list);
    }

    private function listDetails(array $list): array
    {
        $categories = [];
        foreach (query($this->db, 'SELECT id, name, revision FROM categories WHERE list_id = ? ORDER BY sort_order, id',
            [$list['id']]) as $category) {
            $categories[$category['id']] = $category + ['items' => []];
        }
        $items = query($this->db, 'SELECT i.id, i.category_id, i.name, i.quantity, i.note, i.packed, i.revision, LOWER(TRIM(i.name)) AS name_key
            FROM items i JOIN categories c ON c.id = i.category_id WHERE c.list_id = ?
            ORDER BY i.name COLLATE utf8mb4_unicode_520_ci, LOWER(i.name) COLLATE utf8mb4_bin, i.id', [$list['id']]);
        $byName = [];
        foreach ($items as $item) {
            $byName['name:' . $item['name_key']][] = [
                'id' => $item['id'], 'name' => $item['name'],
                'category' => $categories[$item['category_id']]['name'],
            ];
            unset($item['name_key']);
            $item['packed'] = (bool) $item['packed'];
            $item['quantity'] = (int) $item['quantity'];
            $categories[$item['category_id']]['items'][] = $item;
        }
        $duplicates = array_values(array_filter($byName, static fn (array $matches) => count($matches) > 1));
        return $list + ['categories' => array_values($categories), 'duplicates' => $duplicates];
    }

    public function allItems(): array
    {
        $rows = query($this->db, 'SELECT l.id AS list_id, l.name AS list_name, c.id AS group_id, c.name AS group_name,
                LOWER(TRIM(c.name)) AS group_key, i.id AS item_id, i.name, LOWER(TRIM(i.name)) AS item_key,
                i.quantity, i.note, i.packed
            FROM packing_lists l JOIN categories c ON c.list_id = l.id LEFT JOIN items i ON i.category_id = c.id
            WHERE l.owner_id = ?
            ORDER BY TRIM(c.name) COLLATE utf8mb4_unicode_520_ci, LOWER(TRIM(c.name)) COLLATE utf8mb4_bin,
                TRIM(i.name) COLLATE utf8mb4_unicode_520_ci, LOWER(TRIM(i.name)) COLLATE utf8mb4_bin,
                l.sort_order, l.id, c.sort_order, c.id, i.id', [$this->owner]);
        $groups = [];
        foreach ($rows as $row) {
            $groupKey = 'group:' . $row['group_key'];
            $groups[$groupKey] ??= ['id' => $row['group_id'], 'name' => $row['group_name'], 'items' => []];
            if ($row['item_id'] === null) {
                continue;
            }
            $itemKey = 'name:' . $row['item_key'];
            $item = &$groups[$groupKey]['items'][$itemKey];
            $item ??= ['name' => $row['name'], 'packed' => true, 'sources' => []];
            $packed = (bool) $row['packed'];
            $item['packed'] = $item['packed'] && $packed;
            $item['sources'][] = [
                'item' => $row['item_id'], 'list' => $row['list_id'], 'name' => $row['list_name'],
                'packed' => $packed, 'quantity' => (int) $row['quantity'], 'note' => $row['note'],
            ];
            unset($item);
        }
        return ['id' => 'all', 'name' => 'Alle Artikel', 'categories' => array_values(array_map(static function (array $group): array {
            $group['items'] = array_values($group['items']);
            return $group;
        }, $groups))];
    }

    public function nameSuggestions(string $kind, string $prefix): array
    {
        if (!in_array($kind, ['item', 'category'], true)) {
            throw new RequestError('Unbekannter Vorschlagstyp.', 422);
        }
        $prefix = trim($prefix);
        if ($prefix === '') {
            return [];
        }
        packingName($prefix);
        $source = $kind === 'item'
            ? 'items e JOIN categories c ON c.id = e.category_id JOIN packing_lists l ON l.id = c.list_id'
            : 'categories e JOIN packing_lists l ON l.id = e.list_id';
        return query($this->db, "SELECT suggestion.name FROM (
                SELECT MIN(TRIM(e.name) COLLATE utf8mb4_bin) AS name FROM $source
                WHERE l.owner_id = ? AND LEFT(LOWER(TRIM(e.name)), CHAR_LENGTH(CONVERT(? USING utf8mb4))) COLLATE utf8mb4_bin
                    = LOWER(CONVERT(? USING utf8mb4)) COLLATE utf8mb4_bin
                GROUP BY LOWER(TRIM(e.name)) COLLATE utf8mb4_bin
            ) AS suggestion
            ORDER BY suggestion.name COLLATE utf8mb4_unicode_520_ci, suggestion.name LIMIT 8",
            [$this->owner, $prefix, $prefix])->fetchAll(PDO::FETCH_COLUMN);
    }

    public function duplicateReport(): array
    {
        $rows = query($this->db, 'SELECT i.name, LOWER(TRIM(i.name)) AS item_key, c.name AS category,
                LOWER(TRIM(c.name)) AS category_key, l.id AS list, l.name AS list_name
            FROM packing_lists l JOIN categories c ON c.list_id = l.id JOIN items i ON i.category_id = c.id
            WHERE l.owner_id = ?
            ORDER BY TRIM(i.name) COLLATE utf8mb4_unicode_520_ci, LOWER(TRIM(i.name)) COLLATE utf8mb4_bin,
                l.sort_order, l.id, c.sort_order, c.id, i.id', [$this->owner]);
        $items = [];
        foreach ($rows as $row) {
            $key = 'item:' . $row['item_key'];
            $items[$key] ??= ['name' => $row['name'], 'groups' => [], 'sources' => []];
            $items[$key]['groups']['group:' . $row['category_key']] = true;
            $location = $row['list'] . ':' . $row['category_key'];
            $items[$key]['sources'][$location] ??= ['category' => $row['category'], 'list' => $row['list'], 'listName' => $row['list_name']];
        }
        $report = [];
        foreach ($items as $item) {
            if (count($item['groups']) > 1) {
                $report[] = ['name' => $item['name'], 'sources' => array_values($item['sources'])];
            }
        }
        return $report;
    }

    private function matchingItems(string $list, string $name): array
    {
        return query($this->db, 'SELECT i.id, i.name, c.id AS category_id, c.name AS category
            FROM items i JOIN categories c ON c.id = i.category_id
            WHERE c.list_id = ? AND LOWER(TRIM(i.name)) COLLATE utf8mb4_bin = LOWER(TRIM(CONVERT(? USING utf8mb4))) COLLATE utf8mb4_bin
            ORDER BY c.sort_order, c.id, i.id', [$list, $name])->fetchAll();
    }

    private function moveItem(string $item, string $category): void
    {
        query($this->db, 'UPDATE items SET category_id = ?, revision = revision + 1 WHERE id = ?', [$category, $item]);
    }

    private function addItem(string $list, string $category, string $name, int $quantity, string $note, array $data): void
    {
        $matches = $this->matchingItems($list, $name);
        if (isset($data['moveExisting'])) {
            $id = packingId($data['moveExisting']);
            foreach ($matches as $match) {
                if ($match['id'] === $id && $match['category_id'] !== $category) {
                    $this->moveItem($id, $category);
                    return;
                }
            }
            throw new RequestError('Der vorhandene Artikel kann nicht mehr verschoben werden.', 409);
        }
        if ($matches && ($data['allowDuplicate'] ?? false) !== true) {
            throw new PackingDuplicate($matches);
        }
        $this->insertItem($category, $name, $quantity, $note, false);
    }

    private function insertGroup(string $list, array $group, bool $reset, ?int $order = null): void
    {
        $category = $this->insertCategory($list, $group['name'], $order);
        foreach ($group['items'] as $item) {
            $this->insertItem($category, $item['name'], $item['quantity'], $item['note'], !$reset && $item['packed']);
        }
    }

    private function copyToList(string $action, string $source, array $data): void
    {
        $target = $this->listRow($data['targetList'] ?? null)['id'];
        if ($target === $source) {
            throw new RequestError('Wähle eine andere Liste als Ziel.', 422);
        }
        if ($action === 'copy-category') {
            $id = $this->category($source, $data['category'] ?? null);
            foreach ($this->details($source)['categories'] as $group) {
                if ($group['id'] === $id) {
                    $this->insertGroup($target, $group, true);
                    break;
                }
            }
        } else {
            $item = $this->itemRow($source, $data['item'] ?? null);
            $targetGroup = $data['targetCategory'] ?? null;
            $category = $targetGroup === null
                ? $this->insertCategory($target, $item['category'])
                : $this->category($target, $targetGroup);
            // Copying is independent of the source; a conflict can only be resolved by explicit duplication.
            unset($data['moveExisting']);
            $this->addItem($target, $category, $item['name'], (int) $item['quantity'], $item['note'], $data);
        }
        $this->touchList($target);
    }

    private function touchList(string $id): void
    {
        query($this->db, 'UPDATE packing_lists SET revision = revision + 1 WHERE id = ?', [$id]);
    }

    private function insertList(string $name): string
    {
        $order = query($this->db, 'SELECT COALESCE(MAX(sort_order) + 1, 0) FROM packing_lists WHERE owner_id = ?',
            [$this->owner])->fetchColumn();
        $id = newPackingId();
        query($this->db, 'INSERT INTO packing_lists (id, owner_id, name, sort_order) VALUES (?, ?, ?, ?)',
            [$id, $this->owner, $name, $order]);
        return $id;
    }

    private function insertCategory(string $list, string $name, ?int $order = null): string
    {
        $order ??= (int) query($this->db, 'SELECT COALESCE(MAX(sort_order) + 1, 0) FROM categories WHERE list_id = ?',
            [$list])->fetchColumn();
        $id = newPackingId();
        query($this->db, 'INSERT INTO categories (id, list_id, name, sort_order) VALUES (?, ?, ?, ?)',
            [$id, $list, $name, $order]);
        return $id;
    }

    private function insertItem(string $category, string $name, int $quantity, string $note, bool $packed): void
    {
        query($this->db, 'INSERT INTO items (id, category_id, name, quantity, note, packed) VALUES (?, ?, ?, ?, ?, ?)',
            [newPackingId(), $category, $name, $quantity, $note, (int) $packed]);
    }

    public function insertTree(array $list, bool $reset): string
    {
        $id = $this->insertList($list['name']);
        foreach ($list['categories'] as $order => $category) {
            $this->insertGroup($id, $category, $reset, $order);
        }
        return $id;
    }

    private function reorder(?string $listId, string $id, array $data): void
    {
        // Both identifiers are selected server-side.
        $table = $listId === null ? 'packing_lists' : 'categories';
        $scope = $listId === null ? 'owner_id' : 'list_id';
        $parent = $listId ?? $this->owner;
        $ids = query($this->db, "SELECT id FROM $table WHERE $scope = ? ORDER BY sort_order, id", [$parent])
            ->fetchAll(PDO::FETCH_COLUMN);
        $old = array_search($id, $ids, true);
        $direction = $data['direction'] ?? null;
        if ($direction === 'up' || $direction === 'down') {
            $position = $old + ($direction === 'up' ? -1 : 1);
            if (!isset($ids[$position])) {
                return;
            }
        } elseif ($direction === 'before' || $direction === 'after') {
            $target = packingId($data['target'] ?? null);
            $position = array_search($target, $ids, true);
            if ($position === false) {
                throw new RequestError('Ziel für die Sortierung nicht gefunden.', 404);
            }
            if ($target === $id) {
                return;
            }
            $position += ($direction === 'after' ? 1 : 0) - ($position > $old ? 1 : 0);
        } else {
            throw new RequestError('Ungültige Sortierrichtung.', 422);
        }
        array_splice($ids, $old, 1);
        array_splice($ids, $position, 0, [$id]);
        foreach ($ids as $order => $entry) {
            query($this->db, "UPDATE $table SET sort_order = ?, revision = revision + 1 WHERE id = ? AND sort_order <> ?",
                [$order, $entry, $order]);
        }
    }

    public function change(string $action, array $data): array
    {
        if ($action === 'create-list') {
            return ['id' => $this->insertList(packingName($data['name'] ?? null))];
        }
        $list = $this->listRow($data['list'] ?? null);
        $id = $list['id'];
        switch ($action) {
            case 'duplicate-list':
                return ['id' => $this->insertTree([
                    'name' => packingName($data['name'] ?? $list['name']),
                    'categories' => $this->details($id)['categories'],
                ], true)];
            case 'delete-list':
                query($this->db, 'DELETE FROM packing_lists WHERE id = ?', [$id]);
                return [];
            case 'move-list':
                $this->reorder(null, $id, $data);
                return ['id' => $id];
            case 'rename-list':
                query($this->db, 'UPDATE packing_lists SET name = ? WHERE id = ?', [packingName($data['name'] ?? null), $id]);
                break;
            case 'create-category':
                $this->insertCategory($id, packingName($data['name'] ?? null));
                break;
            case 'rename-category':
                $category = $this->category($id, $data['category'] ?? null);
                query($this->db, 'UPDATE categories SET name = ?, revision = revision + 1 WHERE id = ?',
                    [packingName($data['name'] ?? null), $category]);
                break;
            case 'delete-category':
                query($this->db, 'DELETE FROM categories WHERE id = ?', [$this->category($id, $data['category'] ?? null)]);
                break;
            case 'move-category':
                $this->reorder($id, $this->category($id, $data['category'] ?? null), $data);
                break;
            case 'copy-item':
            case 'copy-category':
                $this->copyToList($action, $id, $data);
                return ['id' => $id];
            case 'move-item':
                $this->moveItem($this->item($id, $data['item'] ?? null), $this->category($id, $data['category'] ?? null));
                break;
            case 'create-item':
            case 'edit-item':
                $category = $this->category($id, $data['category'] ?? null);
                $name = packingName($data['name'] ?? null);
                $quantity = packingQuantity(array_key_exists('quantity', $data) ? $data['quantity'] : 1);
                $note = packingNote(array_key_exists('note', $data) ? $data['note'] : '');
                if ($action === 'create-item') {
                    $this->addItem($id, $category, $name, $quantity, $note, $data);
                } else {
                    $item = $this->item($id, $data['item'] ?? null);
                    query($this->db, 'UPDATE items SET category_id = ?, name = ?, quantity = ?, note = ?, revision = revision + 1 WHERE id = ?',
                        [$category, $name, $quantity, $note, $item]);
                }
                break;
            case 'delete-item':
                query($this->db, 'DELETE FROM items WHERE id = ?', [$this->item($id, $data['item'] ?? null)]);
                break;
            case 'pack-item':
                $item = $this->item($id, $data['item'] ?? null);
                $packed = (int) packingBoolean($data['packed'] ?? null);
                if (!query($this->db, 'UPDATE items SET packed = ?, revision = revision + 1 WHERE id = ? AND packed <> ?',
                    [$packed, $item, $packed])->rowCount()) {
                    return ['id' => $id];
                }
                break;
            case 'reset-list':
                query($this->db, 'UPDATE items i JOIN categories c ON c.id = i.category_id
                    SET i.packed = 0, i.revision = i.revision + 1 WHERE c.list_id = ? AND i.packed = 1', [$id]);
                break;
            default:
                throw new RequestError('Unbekannte Aktion.', 400);
        }
        $this->touchList($id);
        return ['id' => $id];
    }
}
