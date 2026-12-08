import { Stack } from 'expo-router';

import { colors } from '@/constants/theme';

export default function AdminLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { color: colors.text },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}>
      <Stack.Screen name="index" options={{ title: 'إدارة المحتوى' }} />
      <Stack.Screen name="create-subject" options={{ title: 'مادة جديدة', presentation: 'modal' }} />
      <Stack.Screen name="create-course" options={{ title: 'فصل جديد', presentation: 'modal' }} />
      <Stack.Screen name="dashboard" options={{ title: 'لوحة المتابعة' }} />
      <Stack.Screen name="instructors" options={{ title: 'المدرسين' }} />
      <Stack.Screen name="users" options={{ title: 'AI Question Limits' }} />
      <Stack.Screen name="video-views" options={{ title: 'حدود مشاهدة الفيديو' }} />
      <Stack.Screen name="subject/[id]" options={{ title: 'الفصول' }} />
      <Stack.Screen name="course/[id]/index" options={{ title: 'المحاضرات' }} />
      <Stack.Screen name="course/[id]/exams" options={{ title: 'الامتحانات' }} />
      <Stack.Screen name="course/[id]/report" options={{ title: 'تقرير الطلاب' }} />
      <Stack.Screen name="lesson/[id]" options={{ title: 'أسئلة الكويز' }} />
      <Stack.Screen name="exam/[id]" options={{ title: 'أسئلة الامتحان' }} />
      <Stack.Screen name="exam/[id]/analytics" options={{ title: 'تحليل الامتحان' }} />
      <Stack.Screen name="exam/[id]/review" options={{ title: 'تصحيح المقالي' }} />
      <Stack.Screen name="attendance/[groupId]" options={{ title: 'تسجيل الحضور' }} />
      <Stack.Screen name="groups" options={{ title: 'مجموعاتي' }} />
    </Stack>
  );
}
