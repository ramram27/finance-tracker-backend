const express = require('express');
const pool = require('../config/database');
const { authenticateToken, checkReadOnlyRestriction } = require('../middleware/auth');
const { validateTransaction } = require('../middleware/validation');
const { setCache, getCache, deleteCachePattern } = require('../utils/cache');
const logger = require('../utils/logger');

const router = express.Router();

// Get transactions with pagination and filtering
router.get('/', authenticateToken, async (req, res) => {
    try {
        const { page = 1, limit = 10, category, type, search, startDate, endDate } = req.query;
        const offset = (page - 1) * limit;
        const userId = req.user.id;

        // Build cache key
        const cacheKey = `transactions:${userId}:${JSON.stringify(req.query)}`;

        // Check cache
        const cached = await getCache(cacheKey);
        if (cached) {
            return res.json(cached);
        }

        // Build query
        let query = `
      SELECT id, amount, type, category, description, date, created_at, updated_at 
      FROM transactions 
      WHERE user_id = $1
    `;

        const params = [userId];
        let paramCount = 1;

        // Add filters
        if (category) {
            query += ` AND category ILIKE $${++paramCount}`;
            params.push(`%${category}%`);
        }

        if (type) {
            query += ` AND type = $${++paramCount}`;
            params.push(type);
        }

        if (search) {
            query += ` AND (description ILIKE $${++paramCount} OR category ILIKE $${paramCount})`;
            params.push(`%${search}%`);
        }

        if (startDate) {
            query += ` AND date >= $${++paramCount}`;
            params.push(startDate);
        }

        if (endDate) {
            query += ` AND date <= $${++paramCount}`;
            params.push(endDate);
        }

        // Get total count
        const countQuery = query.replace(
            'SELECT id, amount, type, category, description, date, created_at, updated_at',
            'SELECT COUNT(*)'
        );
        const countResult = await pool.query(countQuery, params);
        const total = parseInt(countResult.rows[0].count);

        // Add pagination
        query += ` ORDER BY date DESC, created_at DESC LIMIT $${++paramCount} OFFSET $${++paramCount}`;
        params.push(limit, offset);

        const result = await pool.query(query, params);

        const response = {
            transactions: result.rows,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        };

        // Cache for 5 minutes
        await setCache(cacheKey, response, 300);

        res.json(response);
    } catch (error) {
        logger.error('Get transactions error:', error);
        res.status(500).json({ message: 'Failed to fetch transactions' });
    }
});

// Get transaction by ID
router.get('/:id', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const result = await pool.query(
            'SELECT * FROM transactions WHERE id = $1 AND user_id = $2',
            [id, userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: 'Transaction not found' });
        }

        res.json(result.rows[0]);
    } catch (error) {
        logger.error('Get transaction error:', error);
        res.status(500).json({ message: 'Failed to fetch transaction' });
    }
});

// Create transaction
router.post('/', authenticateToken, checkReadOnlyRestriction, validateTransaction, async (req, res) => {
    try {
        const { amount, type, category, description, date } = req.body;
        const userId = req.user.id;

        const result = await pool.query(
            `INSERT INTO transactions (user_id, amount, type, category, description, date) 
       VALUES ($1, $2, $3, $4, $5, $6) 
       RETURNING *`,
            [userId, amount, type, category, description, date || new Date()]
        );

        // Invalidate cache
        await deleteCachePattern(`transactions:${userId}:*`);
        await deleteCachePattern(`analytics:${userId}:*`);

        logger.info(`Transaction created by user ${userId}`);
        res.status(201).json(result.rows[0]);
    } catch (error) {
        logger.error('Create transaction error:', error);
        res.status(500).json({ message: 'Failed to create transaction' });
    }
});

// Update transaction
router.put('/:id', authenticateToken, checkReadOnlyRestriction, validateTransaction, async (req, res) => {
    try {
        const { id } = req.params;
        const { amount, type, category, description, date } = req.body;
        const userId = req.user.id;

        const result = await pool.query(
            `UPDATE transactions 
       SET amount = $1, type = $2, category = $3, description = $4, date = $5, updated_at = NOW()
       WHERE id = $6 AND user_id = $7 
       RETURNING *`,
            [amount, type, category, description, date, id, userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: 'Transaction not found' });
        }

        // Invalidate cache
        await deleteCachePattern(`transactions:${userId}:*`);
        await deleteCachePattern(`analytics:${userId}:*`);

        logger.info(`Transaction ${id} updated by user ${userId}`);
        res.json(result.rows[0]);
    } catch (error) {
        logger.error('Update transaction error:', error);
        res.status(500).json({ message: 'Failed to update transaction' });
    }
});

// Delete transaction
router.delete('/:id', authenticateToken, checkReadOnlyRestriction, async (req, res) => {
    try {
        const { id } = req.params;
        const userId = req.user.id;

        const result = await pool.query(
            'DELETE FROM transactions WHERE id = $1 AND user_id = $2 RETURNING id',
            [id, userId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: 'Transaction not found' });
        }

        // Invalidate cache
        await deleteCachePattern(`transactions:${userId}:*`);
        await deleteCachePattern(`analytics:${userId}:*`);

        logger.info(`Transaction ${id} deleted by user ${userId}`);
        res.json({ message: 'Transaction deleted successfully' });
    } catch (error) {
        logger.error('Delete transaction error:', error);
        res.status(500).json({ message: 'Failed to delete transaction' });
    }
});

// Get categories
router.get('/meta/categories', authenticateToken, async (req, res) => {
    try {
        const userId = req.user.id;
        const cacheKey = `categories:${userId}`;

        // Check cache (1 hour)
        const cached = await getCache(cacheKey);
        if (cached) {
            return res.json(cached);
        }

        const result = await pool.query(
            'SELECT DISTINCT category FROM transactions WHERE user_id = $1 ORDER BY category',
            [userId]
        );

        const categories = result.rows.map(row => row.category);

        // Cache for 1 hour
        await setCache(cacheKey, categories, 3600);

        res.json(categories);
    } catch (error) {
        logger.error('Get categories error:', error);
        res.status(500).json({ message: 'Failed to fetch categories' });
    }
});

module.exports = router;