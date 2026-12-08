import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ImageCropModal } from '@/components/ImageCropPicker';
import { ResolvedImage } from '@/components/ResolvedImage';
import {
  ApiError,
  createLesson,
  deleteLesson,
  deleteLessonCode,
  discardUnsavedUpload,
  generateLessonCodes,
  getCourse,
  getLesson,
  listCourseExams,
  listLessonCodes,
  updateLesson,
  uploadImage,
  uploadVideo,
} from '@/lib/api';
import { colors, radius, spacing } from '@/constants/theme';
import type { CourseDetail, LessonAccessCode } from '@/lib/types';

// Cover picked straight from expo-image-picker, awaiting crop — see
// ImageCropModal's initialSize prop for why width/height are carried through
// from the picker's own asset instead of re-probed later.
type CoverCropTarget = { rawUri: string; width: number; height: number } | null;

// Same lazily-guarded require as app/(tabs)/assistant.tsx's copy button —
// expo-clipboard needs its native module compiled into the app binary, so a
// plain top-level import would crash this whole screen on a build that
// predates adding the dependency. Degrades to "Copy" quietly doing nothing
// useful on such a build instead.
let ClipboardModule: typeof import('expo-clipboard') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  ClipboardModule = require('expo-clipboard');
} catch {
  ClipboardModule = null;
}

export default function ManageCourseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  // What's actually saved for this lecture right now (the lesson's real
  // video_url from the server, or '' while adding a brand-new one) — vs
  // `videoUrl` above, which also tracks whatever was just uploaded in this
  // editing session but not saved yet. Whenever those two differ AND the
  // current `videoUrl` is a "b2:<key>" upload, that upload has nothing in
  // the database pointing at it — see discardIfUnsaved below, which is
  // what stops an upload the admin backs out of (or replaces with another
  // upload before saving) from sitting in R2 forever.
  const [originalVideoUrl, setOriginalVideoUrl] = useState('');
  // Same "unsaved upload" bookkeeping as video above, for the lecture's
  // optional poster-style cover image (Lesson.cover_image_url) — lets the
  // chapter screen show lectures the same way it shows chapters. `coverImageUrl`
  // is what gets saved; `coverImagePreview` is the just-cropped local file
  // shown while it's still uploading/before a save.
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [coverImagePreview, setCoverImagePreview] = useState<string | null>(null);
  const [originalCoverImageUrl, setOriginalCoverImageUrl] = useState<string | null>(null);
  const [uploadingCoverImage, setUploadingCoverImage] = useState(false);
  const [coverCropTarget, setCoverCropTarget] = useState<CoverCropTarget>(null);
  const [content, setContent] = useState('');
  // String, not number, so the field can sit empty (= unlimited) instead of
  // defaulting to 0 — see the max_views comment on Lesson in the backend.
  const [maxViews, setMaxViews] = useState('');
  // Escape hatch from the standalone-exam gate below — see
  // Lesson.exempt_from_exam_gate. Irrelevant (but harmless) for a chapter
  // with no exams at all.
  const [exemptFromExamGate, setExemptFromExamGate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  // 0..1, real bytes-sent-so-far fraction reported by the native upload
  // task (see lib/api.ts's uploadVideo) — not a fake/indeterminate spinner.
  const [uploadProgress, setUploadProgress] = useState(0);
  const [loadingLesson, setLoadingLesson] = useState(false);
  // Redemption codes for whichever lecture is being edited — only
  // meaningful once editingId is set (a brand-new, not-yet-saved lecture has
  // no id to generate codes against yet). See lib/types.ts's
  // LessonAccessCode and the "Access codes" panel in the footer below.
  const [codes, setCodes] = useState<LessonAccessCode[]>([]);
  const [codesLoading, setCodesLoading] = useState(false);
  const [generateCount, setGenerateCount] = useState('10');
  const [generating, setGenerating] = useState(false);

  // Standalone exams now live on their own screen
  // (app/admin/course/[id]/exams.tsx) — this screen only needs the COUNT,
  // for the "Manage Exams" nav card's subtitle below and to decide whether
  // the "skip the exam gate" switch (further down) is even relevant for
  // this chapter.
  const [examsCount, setExamsCount] = useState(0);

  const loadCodes = useCallback((lessonId: string) => {
    setCodesLoading(true);
    listLessonCodes(lessonId)
      .then(setCodes)
      .catch(() => setCodes([]))
      .finally(() => setCodesLoading(false));
  }, []);

  const load = useCallback(() => {
    if (!id) return;
    getCourse(id).then(setCourse).catch(() => {});
    listCourseExams(id)
      .then((list) => setExamsCount(list.length))
      .catch(() => setExamsCount(0));
  }, [id]);

  /** Deletes whatever's currently in `videoUrl` from R2 if — and only if —
   * it's an upload from this editing session that never actually got
   * saved (differs from `originalVideoUrl`, the lecture's real saved
   * value). Safe to call anytime something is about to discard/replace
   * the in-progress edit: right before a fresh upload, on Cancel, and
   * before switching to edit a different lecture. Never touches a video
   * that's actually attached to a lecture — deleting THAT one is the
   * backend's job the moment it's genuinely replaced/removed via Save or
   * Delete (see backend/app/api/routes/lessons.py). */
  const discardIfUnsaved = () => {
    if (videoUrl && videoUrl !== originalVideoUrl) {
      discardUnsavedUpload(videoUrl);
    }
    // Same logic, same reasoning, for the optional cover image.
    if (coverImageUrl && coverImageUrl !== originalCoverImageUrl) {
      discardUnsavedUpload(coverImageUrl);
    }
  };

  // Covers the gap none of the calls to discardIfUnsaved() elsewhere catch:
  // leaving this screen entirely (back button, switching tabs, closing the
  // app) with an uploaded-but-unsaved video still sitting in the form —
  // most easily hit while adding a brand-new lecture, since that mode has
  // no Cancel button to press (there's nothing "saved" to cancel back to).
  // Refs because an effect's cleanup only ever sees the values captured
  // when it first ran, not whatever the state holds by the time the
  // component actually unmounts — these two are kept current every render
  // so the unmount cleanup below always checks the latest values.
  const videoUrlRef = useRef(videoUrl);
  const originalVideoUrlRef = useRef(originalVideoUrl);
  const coverImageUrlRef = useRef(coverImageUrl);
  const originalCoverImageUrlRef = useRef(originalCoverImageUrl);
  useEffect(() => {
    videoUrlRef.current = videoUrl;
    originalVideoUrlRef.current = originalVideoUrl;
  }, [videoUrl, originalVideoUrl]);
  useEffect(() => {
    coverImageUrlRef.current = coverImageUrl;
    originalCoverImageUrlRef.current = originalCoverImageUrl;
  }, [coverImageUrl, originalCoverImageUrl]);
  useEffect(() => {
    return () => {
      const current = videoUrlRef.current;
      const original = originalVideoUrlRef.current;
      if (current && current !== original) {
        discardUnsavedUpload(current);
      }
      const currentCover = coverImageUrlRef.current;
      const originalCover = originalCoverImageUrlRef.current;
      if (currentCover && currentCover !== originalCover) {
        discardUnsavedUpload(currentCover);
      }
    };
  }, []);

  // --- Lecture cover image picking (poster art, same idea as a chapter's
  // own cover_image_url) ---------------------------------------------------
  const pickCoverImage = async () => {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError('محتاجين إذن الوصول للصور عشان تختار صورة.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled || !result.assets?.length) return;
    // Replacing whatever cover is currently sitting unsaved in the form —
    // clean it up first, same reasoning as discardIfUnsaved above.
    if (coverImageUrl && coverImageUrl !== originalCoverImageUrl) {
      discardUnsavedUpload(coverImageUrl);
    }
    const asset = result.assets[0];
    setCoverCropTarget({ rawUri: asset.uri, width: asset.width, height: asset.height });
  };

  const onCoverCropDone = async (croppedUri: string) => {
    setCoverCropTarget(null);
    setUploadingCoverImage(true);
    try {
      const url = await uploadImage(croppedUri, `lecture-cover-${Date.now()}.jpg`, 'image/jpeg');
      setCoverImageUrl(url);
      setCoverImagePreview(croppedUri);
    } catch (e) {
      const detail = e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e);
      setError(`رفع صورة الغلاف فشل: ${detail}`);
    } finally {
      setUploadingCoverImage(false);
    }
  };

  const onPickVideo = async () => {
    setError(null);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        setError('محتاجين إذن الوصول للصور عشان تختار فيديو.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;

      // Uploading a replacement — whatever's currently sitting in
      // `videoUrl` is about to be thrown away. If that was itself an
      // earlier upload in this same session that was never saved, this is
      // the only chance to clean it up (see discardIfUnsaved's comment).
      discardIfUnsaved();

      const asset = result.assets[0];
      // eslint-disable-next-line no-console
      console.log('Picked video asset:', {
        uri: asset.uri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        fileSize: asset.fileSize,
      });

      setUploading(true);
      setUploadProgress(0);
      const url = await uploadVideo(
        asset.uri,
        asset.fileName ?? `lecture-${Date.now()}.mp4`,
        asset.mimeType ?? 'video/mp4',
        setUploadProgress,
      );
      setVideoUrl(url);
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error('Video upload failed:', e);
      const detail = e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e);
      setError(`رفع الفيديو فشل: ${detail}`);
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  useFocusEffect(load);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setVideoUrl('');
    setOriginalVideoUrl('');
    setCoverImageUrl(null);
    setCoverImagePreview(null);
    setOriginalCoverImageUrl(null);
    setContent('');
    setMaxViews('');
    setExemptFromExamGate(false);
    setError(null);
    setCodes([]);
    setGenerateCount('10');
  };

  /** The Cancel button's handler — unlike resetForm() on its own (also used
   * right after a SUCCESSFUL save, when there's nothing to discard because
   * `videoUrl` just became the real saved value), this is a genuine
   * "throw away my edits" — including any not-yet-saved upload. */
  const onCancelEdit = () => {
    discardIfUnsaved();
    resetForm();
  };

  const onEditPress = async (lessonId: string) => {
    // Switching to a different lecture abandons whatever was in progress
    // on the current one — same as Cancel, so the same cleanup applies.
    discardIfUnsaved();
    setError(null);
    setLoadingLesson(true);
    try {
      const lesson = await getLesson(lessonId);
      setEditingId(lesson.id);
      setTitle(lesson.title);
      setVideoUrl(lesson.video_url ?? '');
      setOriginalVideoUrl(lesson.video_url ?? '');
      setCoverImageUrl(lesson.cover_image_url ?? null);
      setCoverImagePreview(null);
      setOriginalCoverImageUrl(lesson.cover_image_url ?? null);
      setContent(lesson.content ?? '');
      setMaxViews(lesson.max_views != null ? String(lesson.max_views) : '');
      setExemptFromExamGate(lesson.exempt_from_exam_gate);
      setGenerateCount('10');
      loadCodes(lesson.id);
    } catch {
      setError('مقدرناش نحمّل المحاضرة دي. حاول تاني.');
    } finally {
      setLoadingLesson(false);
    }
  };

  const onGenerateCodes = async () => {
    if (!editingId || generating) return;
    const count = Number(generateCount.trim());
    if (!Number.isInteger(count) || count < 1 || count > 500) {
      Alert.alert('عدد غير صحيح', 'اكتب رقم صحيح من 1 لـ 500.');
      return;
    }
    setGenerating(true);
    try {
      await generateLessonCodes(editingId, count);
      loadCodes(editingId);
    } catch (e) {
      Alert.alert('مقدرناش نعمل الأكواد', e instanceof ApiError ? e.message : 'حصلت مشكلة. حاول تاني.');
    } finally {
      setGenerating(false);
    }
  };

  const onCopyCode = async (code: string) => {
    if (!ClipboardModule) return;
    try {
      await ClipboardModule.setStringAsync(code);
    } catch {
      // best-effort only
    }
  };

  const onCopyAllUnused = async () => {
    const unused = codes.filter((c) => !c.redeemed).map((c) => c.code);
    if (!unused.length || !ClipboardModule) return;
    try {
      await ClipboardModule.setStringAsync(unused.join('\n'));
      Alert.alert('اتنسخ', `اتنسخ ${unused.length} كود مش مستخدم.`);
    } catch {
      // best-effort only
    }
  };

  const onDeleteCode = (code: LessonAccessCode) => {
    if (!editingId) return;
    Alert.alert('تمسح الكود ده؟', `الكود "${code.code}" هيبطل يشتغل. مينفعش ترجّعه بعد كده.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'مسح',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteLessonCode(editingId, code.id);
            loadCodes(editingId);
          } catch (e) {
            Alert.alert('مقدرناش نمسح', e instanceof ApiError ? e.message : 'حصلت مشكلة. حاول تاني.');
          }
        },
      },
    ]);
  };

  const onSubmit = async () => {
    if (!id || !title.trim()) return;
    setError(null);

    // Empty = unlimited (null). Otherwise must be a whole number >= 1 — a
    // limit of 0 would just be a confusing way to say "never allowed".
    let maxViewsValue: number | null = null;
    if (maxViews.trim()) {
      const parsed = Number(maxViews.trim());
      if (!Number.isInteger(parsed) || parsed < 1) {
        setError('حد المشاهدة لازم يكون رقم صحيح 1 أو أكتر (أو سيبه فاضي من غير حد).');
        return;
      }
      maxViewsValue = parsed;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        await updateLesson(editingId, {
          title: title.trim(),
          video_url: videoUrl.trim() || undefined,
          // Sent as an explicit null (not omitted via `?? undefined`) when
          // the cover was removed, so the backend's exclude_unset check sees
          // it as a real "set to nothing" and cleans up the old upload —
          // same convention as Question.image_url (see backend/app/api/routes/questions.py).
          cover_image_url: coverImageUrl,
          content: content.trim() || undefined,
          max_views: maxViewsValue,
          exempt_from_exam_gate: exemptFromExamGate,
        });
      } else {
        await createLesson({
          course_id: id,
          title: title.trim(),
          video_url: videoUrl.trim() || undefined,
          cover_image_url: coverImageUrl ?? undefined,
          content: content.trim() || undefined,
          max_views: maxViewsValue,
          exempt_from_exam_gate: exemptFromExamGate,
        });
      }
      resetForm();
      load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'حصلت مشكلة.');
    } finally {
      setSubmitting(false);
    }
  };

  const onDelete = (lessonId: string, lessonTitle: string) => {
    Alert.alert('تمسح المحاضرة؟', `هتتمسح "${lessonTitle}" نهائيًا. مينفعش ترجّعها بعد كده.`, [
      { text: 'إلغاء', style: 'cancel' },
      {
        text: 'مسح',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteLesson(lessonId);
            if (editingId === lessonId) {
              // The lecture's own saved video is cleaned up server-side as
              // part of deleting it (see backend/app/api/routes/lessons.py)
              // — this is only for a NOT-yet-saved replacement upload
              // still sitting in the form for the lecture that just got
              // deleted out from under it.
              discardIfUnsaved();
              resetForm();
            }
            load();
          } catch (e) {
            Alert.alert('مقدرناش نمسح', e instanceof ApiError ? e.message : 'حصلت مشكلة. حاول تاني.');
          }
        },
      },
    ]);
  };

  if (!course) return null;

  return (
    <>
    <FlatList
      style={styles.container}
      contentContainerStyle={{ padding: 20 }}
      data={course.lessons}
      keyExtractor={(l) => l.id}
      ListHeaderComponent={
        <>
          {/* Exams now live on their own dedicated screen instead of being
              a form buried at the bottom of this lecture editor — see
              app/admin/course/[id]/exams.tsx. This card is the one, obvious
              way in from here. */}
          <Pressable
            style={({ pressed }) => [styles.examsNavCard, pressed && styles.examsNavCardPressed]}
            onPress={() => router.push(`/admin/course/${id}/exams`)}
          >
            <View style={styles.examsNavIconWrap}>
              <Text style={styles.examsNavIcon}>📝</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.examsNavTitle}>إدارة الامتحانات</Text>
              <Text style={styles.examsNavSubtitle}>
                {examsCount ? `${examsCount === 1 ? 'امتحان واحد' : `${examsCount} امتحانات`} في الفصل ده` : 'مفيش امتحانات لسه — ضيف واحد'}
              </Text>
            </View>
            <Text style={styles.examsNavArrow}>›</Text>
          </Pressable>

          <Text style={styles.title}>{course.title} — Lectures</Text>
        </>
      }
      renderItem={({ item, index }) => (
        <View style={[styles.row, editingId === item.id && styles.rowEditing]}>
          <Pressable style={styles.rowMain} onPress={() => onEditPress(item.id)} disabled={loadingLesson}>
            {item.cover_image_url ? (
              <ResolvedImage
                url={item.cover_image_url}
                style={styles.rowThumb}
                containerStyle={styles.rowThumb}
                resizeMode="contain"
              />
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={styles.rowTitle}>
                {index + 1}. {item.title}
              </Text>
              {item.video_url ? <Text style={styles.rowMeta}>▶️ فيه فيديو</Text> : null}
              {item.max_views != null ? (
                <Text style={styles.rowMeta}>🔒 حد المشاهدة: {item.max_views}</Text>
              ) : null}
            </View>
          </Pressable>
          <Pressable onPress={() => router.push(`/admin/lesson/${item.id}`)} style={{ marginRight: 14 }}>
            <Text style={styles.quizLinkText}>الكويز</Text>
          </Pressable>
          <Pressable onPress={() => onDelete(item.id, item.title)}>
            <Text style={styles.removeText}>مسح</Text>
          </Pressable>
        </View>
      )}
      ListEmptyComponent={<Text style={styles.empty}>مفيش محاضرات لسه — ضيف واحدة تحت.</Text>}
      ListFooterComponent={
        <>
          <Text style={styles.label}>
            {editingId ? 'بتعدّل محاضرة — اضغط على غيرها للتبديل، أو ضيف جديدة تحت' : 'إضافة محاضرة'}
          </Text>
          <Text style={styles.hint}>
            اضغط على محاضرة من فوق عشان تعدّل عنوانها أو الفيديو بدل ما تضيفها تاني.
          </Text>
          <TextInput
            style={styles.input}
            placeholder="عنوان المحاضرة"
            placeholderTextColor={colors.textFaint}
            value={title}
            onChangeText={setTitle}
          />
          <TextInput
            style={styles.input}
            placeholder="الصق رابط الفيديو (اختياري لو هترفع ملف تحت)"
            placeholderTextColor={colors.textFaint}
            autoCapitalize="none"
            keyboardType="url"
            value={videoUrl}
            onChangeText={setVideoUrl}
          />
          <Text style={styles.hint}>
            الملف اللي هترفعه بيتخزن في مساحة الفيديو الخاصة بينا — من غير علامة أي موقع تاني، ومن غير رابط
            حد بره التطبيق يقدر يفتحه. ولو تحب، رابط يوتيوب (أو غيره) لسه شغال برضه.
          </Text>
          <Pressable style={styles.uploadButton} onPress={onPickVideo} disabled={uploading}>
            {uploading ? (
              <View style={styles.progressWrap}>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${Math.round(uploadProgress * 100)}%` }]} />
                </View>
                <Text style={styles.progressLabel}>
                  {Math.round(uploadProgress * 100)}% اترفع · فاضل {Math.round((1 - uploadProgress) * 100)}%
                </Text>
              </View>
            ) : (
              <Text style={styles.uploadButtonText}>📤 أو ارفع فيديو من الجهاز</Text>
            )}
          </Pressable>

          <Text style={styles.imageLabel}>صورة الغلاف (اختياري)</Text>
          <Text style={styles.hint}>
            بتظهر كبوستر في صفحة الفصل عند الطالب، بنفس شكل أغلفة الفصول. سيبها فاضية عشان يظهر
            مربع بسيط بدالها.
          </Text>
          {coverImagePreview || coverImageUrl ? (
            <View style={styles.imagePreviewWrap}>
              {coverImagePreview ? (
                <Image source={{ uri: coverImagePreview }} style={styles.imagePreview} resizeMode="contain" />
              ) : (
                <ResolvedImage
                  url={coverImageUrl}
                  style={styles.imagePreview}
                  containerStyle={styles.imagePreview}
                  resizeMode="contain"
                />
              )}
            </View>
          ) : null}
          <View style={styles.imageActionsRow}>
            <Pressable style={styles.imageButton} onPress={pickCoverImage} disabled={uploadingCoverImage}>
              {uploadingCoverImage ? (
                <ActivityIndicator color={colors.primary} size="small" />
              ) : (
                <Text style={styles.imageButtonText}>{coverImageUrl ? 'غيّر الغلاف' : 'إضافة صورة غلاف'}</Text>
              )}
            </Pressable>
            {coverImageUrl ? (
              <Pressable
                style={styles.imageButton}
                onPress={() => {
                  setCoverImageUrl(null);
                  setCoverImagePreview(null);
                }}
                disabled={uploadingCoverImage}
              >
                <Text style={styles.imageRemoveText}>إزالة</Text>
              </Pressable>
            ) : null}
          </View>

          <TextInput
            style={[styles.input, styles.multiline]}
            placeholder="ملاحظات / وصف (اختياري)"
            placeholderTextColor={colors.textFaint}
            multiline
            value={content}
            onChangeText={setContent}
          />
          <TextInput
            style={styles.input}
            placeholder="حد المشاهدة لكل طالب (اختياري — فاضي يعني من غير حد)"
            placeholderTextColor={colors.textFaint}
            keyboardType="number-pad"
            value={maxViews}
            onChangeText={setMaxViews}
          />
          <Text style={styles.hint}>
            لو حطيت رقم، كل طالب هيقدر يفتح فيديو المحاضرة العدد ده بس. ولو طالب خلّص الحد بالغلط
            (زي إعادة تحميل من غير قصد) تقدر تصلّحه من إدارة المحتوى ← حدود مشاهدة الفيديو.
          </Text>

          {examsCount ? (
            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchLabel}>المحاضرة دي متتقفلش بالامتحان</Text>
                <Text style={styles.hint}>
                  الفصل ده فيه امتحانات مستقلة (شوف "إدارة الامتحانات" فوق). شغّل الاختيار ده عشان المحاضرة دي
                  تفضل مفتوحة حتى لو الطالب لسه منجحش في امتحان قبلها.
                </Text>
              </View>
              <Switch
                value={exemptFromExamGate}
                onValueChange={setExemptFromExamGate}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>
          ) : null}

          {editingId ? (
            <View style={styles.codesPanel}>
              <Text style={styles.codesPanelTitle}>🔑 أكواد الدخول</Text>
              <Text style={styles.hint}>
                اختياري، ومنفصل عن حد المشاهدة. اعمل أكواد تُستخدم مرة واحدة ووزّعها — أول ما تعمل ولو كود واحد،
                أي طالب هيحتاج كود صحيح عشان يفتح فيديو المحاضرة (غير حد المشاهدة). سيبها فاضية
                عشان المحاضرة تفضل مفتوحة للكل زي العادي.
              </Text>
              <View style={styles.codesGenerateRow}>
                <TextInput
                  style={[styles.input, styles.codesCountInput]}
                  keyboardType="number-pad"
                  value={generateCount}
                  onChangeText={setGenerateCount}
                />
                <Pressable style={styles.codesGenerateButton} onPress={onGenerateCodes} disabled={generating}>
                  {generating ? (
                    <ActivityIndicator color={colors.onPrimary} size="small" />
                  ) : (
                    <Text style={styles.codesGenerateButtonText}>إنشاء</Text>
                  )}
                </Pressable>
              </View>

              {codesLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginTop: 12 }} />
              ) : codes.length ? (
                <>
                  <View style={styles.codesSummaryRow}>
                    <Text style={styles.codesSummaryText}>
                      {codes.filter((c) => !c.redeemed).length} unused · {codes.filter((c) => c.redeemed).length} used
                      · {codes.length} total
                    </Text>
                    <Pressable onPress={onCopyAllUnused}>
                      <Text style={styles.codesCopyAllText}>نسخ كل غير المستخدم</Text>
                    </Pressable>
                  </View>
                  {codes.map((c) => (
                    <View key={c.id} style={styles.codeRow}>
                      <Text style={[styles.codeRowText, c.redeemed && styles.codeRowTextUsed]}>{c.code}</Text>
                      <Text style={[styles.codeRowStatus, c.redeemed && styles.codeRowStatusUsed]}>
                        {c.redeemed ? 'مستخدم' : 'متاح'}
                      </Text>
                      <Pressable onPress={() => onCopyCode(c.code)} style={{ marginLeft: 10 }}>
                        <Text style={styles.codeRowAction}>نسخ</Text>
                      </Pressable>
                      {!c.redeemed ? (
                        <Pressable onPress={() => onDeleteCode(c)} style={{ marginLeft: 10 }}>
                          <Text style={styles.codeRowActionDelete}>مسح</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ))}
                </>
              ) : (
                <Text style={[styles.hint, { marginTop: 8 }]}>لسه مفيش أكواد للمحاضرة دي.</Text>
              )}
            </View>
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.formActions}>
            {editingId ? (
              <Pressable style={styles.cancelButton} onPress={onCancelEdit}>
                <Text style={styles.cancelButtonText}>إلغاء</Text>
              </Pressable>
            ) : null}
            <Pressable style={[styles.button, styles.formActionsButton]} onPress={onSubmit} disabled={submitting}>
              {submitting ? (
                <ActivityIndicator color={colors.onPrimary} />
              ) : (
                <Text style={styles.buttonText}>{editingId ? 'حفظ التعديلات' : 'إضافة المحاضرة'}</Text>
              )}
            </Pressable>
          </View>
        </>
      }
    />
    <ImageCropModal
      visible={!!coverCropTarget}
      imageUri={coverCropTarget?.rawUri ?? null}
      initialSize={coverCropTarget ? { width: coverCropTarget.width, height: coverCropTarget.height } : null}
      aspectRatio={16 / 9}
      title="قص صورة الغلاف"
      onCancel={() => setCoverCropTarget(null)}
      onDone={onCoverCropDone}
    />
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  title: { fontSize: 20, fontWeight: '700', marginBottom: spacing.sm, color: colors.text },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  rowEditing: { backgroundColor: colors.primary + '14', borderRadius: radius.md, paddingHorizontal: 8 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowThumb: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowMeta: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  quizLinkText: { color: colors.primary, fontWeight: '600' },
  removeText: { color: colors.danger, fontWeight: '600' },
  empty: { color: colors.textFaint, marginVertical: 20 },
  label: { fontSize: 14, color: colors.textMuted, marginTop: 16, marginBottom: 4 },
  hint: { fontSize: 12, color: colors.textFaint, marginBottom: 10 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 14,
    fontSize: 16,
    marginBottom: 10,
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
  },
  multiline: { minHeight: 80, textAlignVertical: 'top' },
  uploadButton: {
    borderWidth: 1,
    borderColor: colors.primary,
    borderStyle: 'dashed',
    borderRadius: radius.md,
    padding: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  uploadButtonText: { color: colors.primary, fontWeight: '600' },
  progressWrap: { width: '100%', alignItems: 'center' },
  progressTrack: {
    width: '100%',
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
    marginBottom: 6,
  },
  progressFill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
  progressLabel: { color: colors.primary, fontWeight: '600', fontSize: 12 },
  imageLabel: { fontSize: 14, color: colors.textMuted, marginTop: 16, marginBottom: 4 },
  imagePreviewWrap: { marginBottom: 10 },
  imagePreview: {
    width: '100%',
    // Matches the crop tool's own aspectRatio={16/9} below exactly, so this
    // preview shows the cover the same way the student-facing lecture grid
    // will (see app/(tabs)/courses/[subjectId]/[courseId].tsx's
    // posterCoverWrap) — a static px height here was only an approximation
    // of 16:9 and could show a sliver of letterbox bar that isn't actually
    // there once displayed at the real card width.
    aspectRatio: 16 / 9,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  imageActionsRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  imageButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageButtonText: { color: colors.primary, fontWeight: '600' },
  imageRemoveText: { color: colors.danger, fontWeight: '600' },
  formActions: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  formActionsButton: { flex: 1, marginBottom: 0 },
  cancelButton: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  cancelButtonText: { color: colors.textMuted, fontWeight: '600' },
  button: { backgroundColor: colors.primary, borderRadius: radius.md, padding: 14, alignItems: 'center', marginBottom: 20 },
  buttonText: { color: colors.onPrimary, fontWeight: '600', fontSize: 16 },
  error: { color: colors.danger, marginBottom: 10 },

  // "Manage Exams" nav card — same pattern as the admin home screen's
  // "AI Question Limits" / "Video View Limits" quick-nav cards, so exams
  // read as their own proper destination instead of a form tucked into
  // this lecture editor.
  examsNavCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.accent + '14',
    borderWidth: 1,
    borderColor: colors.accent + '33',
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 20,
    gap: spacing.md,
  },
  examsNavCardPressed: { backgroundColor: colors.accent + '22' },
  examsNavIconWrap: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accent + '26',
    alignItems: 'center',
    justifyContent: 'center',
  },
  examsNavIcon: { fontSize: 22 },
  examsNavTitle: { color: colors.text, fontWeight: '700', fontSize: 15 },
  examsNavSubtitle: { color: colors.textMuted, fontSize: 12, marginTop: 2 },
  examsNavArrow: { fontSize: 22, color: colors.accent, fontWeight: '600' },

  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 10,
  },
  switchLabel: { color: colors.text, fontWeight: '600', fontSize: 13, marginBottom: 2 },
  codesPanel: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    marginTop: 6,
    marginBottom: 14,
    backgroundColor: colors.surfaceAlt,
  },
  codesPanelTitle: { color: colors.text, fontWeight: '700', fontSize: 14, marginBottom: 4 },
  codesGenerateRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  codesCountInput: { flex: 1, marginBottom: 0, paddingVertical: 10 },
  codesGenerateButton: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  codesGenerateButtonText: { color: colors.onPrimary, fontWeight: '600' },
  codesSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    marginBottom: 4,
  },
  codesSummaryText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  codesCopyAllText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  codeRowText: { color: colors.text, fontWeight: '700', letterSpacing: 0.5, flex: 1 },
  codeRowTextUsed: { color: colors.textFaint, textDecorationLine: 'line-through' },
  codeRowStatus: { color: colors.accentDark, fontSize: 11, fontWeight: '600' },
  codeRowStatusUsed: { color: colors.textFaint },
  codeRowAction: { color: colors.primary, fontSize: 12, fontWeight: '600' },
  codeRowActionDelete: { color: colors.danger, fontSize: 12, fontWeight: '600' },
});
