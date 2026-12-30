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

    private function item(string $listId, mixed $id): string
    {
        $id = packingId($id);
        if (!query($this->db, 'SELECT 1 FROM items i JOIN categories c ON c.id = i.category_id
            WHERE i.id = ? AND c.list_id = ?', [$id, $listId])->fetchColumn()) {
            throw new RequestError('Artikel nicht gefunden.', 404);
        }
        return $id;
    }

    public function details(mixed $id): array
    {
        $list = $this->listRow($id);
        $categories = [];
        foreach (query($this->db, 'SELECT id, name, revision FROM categories WHERE list_id = ? ORDER BY sort_order, id',
            [$list['id']]) as $category) {
            $categories[$category['id']] = $category + ['items' => []];
        }
        $items = query($this->db, 'SELECT i.id, i.category_id, i.name, i.quantity, i.note, i.packed, i.revision
            FROM items i JOIN categories c ON c.id = i.category_id WHERE c.list_id = ?
            ORDER BY i.name COLLATE utf8mb4_unicode_520_ci, LOWER(i.name) COLLATE utf8mb4_bin, i.id', [$list['id']]);
        foreach ($items as $item) {
            $item['packed'] = (bool) $item['packed'];
            $item['quantity'] = (int) $item['quantity'];
            $categories[$item['category_id']]['items'][] = $item;
        }
        return $list + ['categories' => array_values($categories)];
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
            $categoryId = $this->insertCategory($id, $category['name'], $order);
            foreach ($category['items'] as $item) {
                $this->insertItem($categoryId, $item['name'], $item['quantity'], $item['note'], !$reset && $item['packed']);
            }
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
            case 'create-item':
            case 'edit-item':
                $category = $this->category($id, $data['category'] ?? null);
                $name = packingName($data['name'] ?? null);
                $quantity = packingQuantity(array_key_exists('quantity', $data) ? $data['quantity'] : 1);
                $note = packingNote(array_key_exists('note', $data) ? $data['note'] : '');
                if ($action === 'create-item') {
                    $this->insertItem($category, $name, $quantity, $note, false);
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
                query($this->db, 'UPDATE items SET packed = ?, revision = revision + 1 WHERE id = ?',
                    [(int) packingBoolean($data['packed'] ?? null), $item]);
                break;
            case 'reset-list':
                query($this->db, 'UPDATE items i JOIN categories c ON c.id = i.category_id
                    SET i.packed = 0, i.revision = i.revision + 1 WHERE c.list_id = ? AND i.packed = 1', [$id]);
                break;
            default:
                throw new RequestError('Unbekannte Aktion.', 400);
        }
        query($this->db, 'UPDATE packing_lists SET revision = revision + 1 WHERE id = ?', [$id]);
        return ['id' => $id];
    }
}
