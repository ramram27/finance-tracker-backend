const express = require('express');
const pool = require('../config/database');
const { authenticateToken } = require('../middleware/auth');
const { setCache, getCache } = require('../utils/cache');
const logger = require('../utils/logger');

const router = express.Router();

// Get dashboard overview
router.get('/overview', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { year = new Date().getFullYear(), month } = req.query;

    const cacheKey = `analytics:${userId}:overview:${year}:${month || 'all'}`;

    // Check cache (15 minutes)
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    let dateFilter = 'EXTRACT(YEAR FROM date) = $2';
    const params = [userId, year];

    if (month) {
      dateFilter += ' AND EXTRACT(MONTH FROM date) = $3';
      params.push(month);
    }

    // Get total income and expenses
    const totalsQuery = `
      SELECT 
        type,
        SUM(amount) as total,
        COUNT(*) as count
      FROM transactions 
      WHERE user_id = $1 AND ${dateFilter}
      GROUP BY type
    `;

    const totalsResult = await pool.query(totalsQuery, params);

    let totalIncome = 0, totalExpenses = 0, incomeCount = 0, expenseCount = 0;

    totalsResult.rows.forEach(row => {
      if (row.type === 'income') {
        totalIncome = parseFloat(row.total);
        incomeCount = parseInt(row.count);
      } else {
        totalExpenses = parseFloat(row.total);
        expenseCount = parseInt(row.count);
      }
    });

    // Get category breakdown
    const categoryQuery = `
      SELECT 
        category,
        type,
        SUM(amount) as total,
        COUNT(*) as count
      FROM transactions 
      WHERE user_id = $1 AND ${dateFilter}
      GROUP BY category, type
      ORDER BY total DESC
    `;

    const categoryResult = await pool.query(categoryQuery, params);

    // Get monthly trends (last 12 months)
    const trendsQuery = `
      SELECT 
        EXTRACT(YEAR FROM date) as year,
        EXTRACT(MONTH FROM date) as month,
        type,
        SUM(amount) as total
      FROM transactions 
      WHERE user_id = $1 
        AND date >= CURRENT_DATE - INTERVAL '12 months'
      GROUP BY EXTRACT(YEAR FROM date), EXTRACT(MONTH FROM date), type
      ORDER BY year, month
    `;

    const trendsResult = await pool.query(trendsQuery, [userId]);

    const response = {
      summary: {
        totalIncome,
        totalExpenses,
        netIncome: totalIncome - totalExpenses,
        incomeCount,
        expenseCount
      },
      categoryBreakdown: categoryResult.rows,
      monthlyTrends: trendsResult.rows
    };

    // Cache for 15 minutes
    await setCache(cacheKey, response, 900);

    res.json(response);
  } catch (error) {
    logger.error('Get analytics overview error:', error);
    res.status(500).json({ message: 'Failed to fetch analytics overview' });
  }
});

// Get spending by category
router.get('/categories', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { year = new Date().getFullYear(), type = 'expense' } = req.query;

    const cacheKey = `analytics:${userId}:categories:${year}:${type}`;

    // Check cache
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    const query = `
      SELECT 
        category,
        SUM(amount) as total,
        COUNT(*) as count,
        AVG(amount) as average
      FROM transactions 
      WHERE user_id = $1 
        AND type = $2 
        AND EXTRACT(YEAR FROM date) = $3
      GROUP BY category
      ORDER BY total DESC
    `;

    const result = await pool.query(query, [userId, type, year]);

    // Cache for 15 minutes
    await setCache(cacheKey, result.rows, 900);

    res.json(result.rows);
  } catch (error) {
    logger.error('Get category analytics error:', error);
    res.status(500).json({ message: 'Failed to fetch category analytics' });
  }
});

// Get income vs expense trends
router.get('/trends', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const { period = 'monthly', months = 12 } = req.query;

    const cacheKey = `analytics:${userId}:trends:${period}:${months}`;

    // Check cache
    const cached = await getCache(cacheKey);
    if (cached) {
      return res.json(cached);
    }

    let groupBy, dateFilter;

    if (period === 'daily') {
      groupBy = 'DATE(date)';
      dateFilter = `date >= CURRENT_DATE - INTERVAL '${months * 30} days'`;
    } else if (period === 'weekly') {
      groupBy = 'DATE_TRUNC(\'week\', date)';
      dateFilter = `date >= CURRENT_DATE - INTERVAL '${months * 4} weeks'`;
    } else {
      groupBy = 'DATE_TRUNC(\'month\', date)';
      dateFilter = `date >= CURRENT_DATE - INTERVAL '${months} months'`;
    }

    const query = `
      SELECT 
        ${groupBy} as period,
        type,
        SUM(amount) as total,
        COUNT(*) as count
      FROM transactions 
      WHERE user_id = $1 AND ${dateFilter}
      GROUP BY ${groupBy}, type
      ORDER BY period
    `;

    const result = await pool.query(query, [userId]);

    // Cache for 15 minutes
    await setCache(cacheKey, result.rows, 900);

    res.json(result.rows);
  } catch (error) {
    logger.error('Get trends analytics error:', error);
    res.status(500).json({ message: 'Failed to fetch trends analytics' });
  }
});

module.exports = router;