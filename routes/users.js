const express = require('express');
const pool = require('../config/database');
const { authenticateToken, authorize } = require('../middleware/auth');
const logger = require('../utils/logger');

const router = express.Router();

// Get all users (admin only)
router.get('/', authenticateToken, authorize(['admin']), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id, email, role, created_at FROM users ORDER BY created_at DESC'
        );

        res.json(result.rows);
    } catch (error) {
        logger.error('Get users error:', error);
        res.status(500).json({ message: 'Failed to fetch users' });
    }
});

// Update user role (admin only)
router.put('/:id/role', authenticateToken, authorize(['admin']), async (req, res) => {
    try {
        const { id } = req.params;
        const { role } = req.body;

        const validRoles = ['admin', 'user', 'read-only'];
        if (!validRoles.includes(role)) {
            return res.status(400).json({ message: 'Invalid role' });
        }

        const result = await pool.query(
            'UPDATE users SET role = $1 WHERE id = $2 RETURNING id, email, role',
            [role, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        logger.info(`User ${id} role updated to ${role} by admin ${req.user.id}`);
        res.json(result.rows[0]);
    } catch (error) {
        logger.error('Update user role error:', error);
        res.status(500).json({ message: 'Failed to update user role' });
    }
});

// Delete user (admin only)
router.delete('/:id', authenticateToken, authorize(['admin']), async (req, res) => {
    try {
        const { id } = req.params;

        // Don't allow admin to delete themselves
        if (id === req.user.id.toString()) {
            return res.status(400).json({ message: 'Cannot delete your own account' });
        }

        const result = await pool.query(
            'DELETE FROM users WHERE id = $1 RETURNING id, email',
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: 'User not found' });
        }

        logger.info(`User ${id} deleted by admin ${req.user.id}`);
        res.json({ message: 'User deleted successfully' });
    } catch (error) {
        logger.error('Delete user error:', error);
        res.status(500).json({ message: 'Failed to delete user' });
    }
});

// Get current user profile
router.get('/profile', authenticateToken, async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id, email, role, created_at FROM users WHERE id = $1',
            [req.user.id]
        );

        res.json(result.rows[0]);
    } catch (error) {
        logger.error('Get profile error:', error);
        res.status(500).json({ message: 'Failed to fetch profile' });
    }
});

module.exports = router;