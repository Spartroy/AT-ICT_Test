const User = require('../models/User');
const router = require('../routes/authRoutes');
const { updateProfile } = require('../controllers/authController');

const paths = router.stack.filter(l => l.route).map(l => l.route.path);

const fakeUser = (role, extra) => ({ role, email: 'x@example.com', getRoleData: () => ({}), save: jest.fn(), ...extra });
const send = async (user, body) => {
  jest.spyOn(User, 'findById').mockResolvedValue(user);
  const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
  await updateProfile({ user: { id: 'u1' }, body }, res);
  return res;
};

afterEach(() => jest.restoreAllMocks());

describe('account security', () => {
  it('has no open sign-up route, so nobody can make themself a teacher', () => {
    expect(paths).toContain('/login');
    expect(paths).not.toContain('/register');
  });

  it("does not let a parent link a child through their profile", async () => {
    const user = fakeUser('parent', { parentInfo: { children: [] } });
    const res = await send(user, { roleSpecificData: { children: [{ studentId: '507f1f77bcf86cd799439011' }] } });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(user.parentInfo.children).toEqual([]);
  });

  it('does not let a student set their points or group, but still saves their name', async () => {
    const user = fakeUser('student', { studentInfo: { group: 'A', points: { total: 5 } } });
    await send(user, { firstName: ' Sara ', roleSpecificData: { group: 'VIP', points: { total: 999999 } } });
    expect(user.studentInfo).toEqual({ group: 'A', points: { total: 5 } });
    expect(user.firstName).toBe('Sara');
    expect(user.save).toHaveBeenCalled();
  });
});
