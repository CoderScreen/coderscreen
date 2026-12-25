import { Button } from '@coderscreen/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@coderscreen/ui/dialog';
import { Input } from '@coderscreen/ui/input';
import { Skeleton } from '@coderscreen/ui/skeleton';
import { Tooltip } from '@coderscreen/ui/tooltip';
import {
  RiArrowLeftLine,
  RiCheckLine,
  RiCloseLine,
  RiCornerDownLeftLine,
  RiEditLine,
  RiPlayLine,
} from '@remixicon/react';
import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { cx } from '@/lib/utils';
import { useEndRoom, useRoom, useUpdateRoom } from '@/query/room.query';

export const HostRoomHeader = () => {
  const { room, isLoading } = useRoom();
  const { updateRoom } = useUpdateRoom();

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [title, setTitle] = useState(room?.title);

  const [isEndInterviewOpen, setIsEndInterviewOpen] = useState(false);

  const [copied, setCopied] = useState(false);

  const { endRoom, isLoading: isEndingRoom } = useEndRoom();

  // Check if room is in read-only mode (completed)
  const isReadOnly = room?.status === 'completed';

  const handleCopyLink = async () => {
    if (!room) {
      return;
    }

    try {
      const shareLink = `${window.location.origin}/room/${room.id}`;
      await navigator.clipboard.writeText(shareLink);
      setCopied(true);
      toast.success('Link copied to clipboard!');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy link');
    }
  };

  const handleSaveTitle = async () => {
    if (!title || title.trim().length < 3) {
      toast.error('Room title must be at least 3 characters long');
      setTitle(room?.title); // Reset to original title
      setIsEditingTitle(false);
      return;
    }

    setIsEditingTitle(false);

    if (!room || title.trim() === room.title) {
      return;
    }

    await updateRoom({
      id: room.id,
      data: {
        title: title.trim(),
      },
    });
  };

  const handleEndInterview = async () => {
    await endRoom();
    setIsEndInterviewOpen(false);
  };

  useEffect(() => {
    if (room && !isEditingTitle) {
      setTitle(room.title);
    }
  }, [room, isEditingTitle]);

  return (
    <div className='flex items-center justify-between p-4 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60'>
      {/* Room Title Section */}
      <div className='flex items-center'>
        <Tooltip triggerAsChild content='Back to Home'>
          <Link to='/'>
            <Button
              asChild
              variant='icon'
              icon={RiArrowLeftLine}
              className='text-muted-foreground'
            />
          </Link>
        </Tooltip>

        <div className='max-w-80'>
          {isEditingTitle && !isReadOnly ? (
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={handleSaveTitle}
              className='p-0'
              inputClassName='p-0 text-lg sm:text-lg border-none shadow-none ring-0 focus-visible:ring-0 focus-visible:ring-offset-0 outline-none'
              autoFocus
            />
          ) : isLoading ? (
            <Skeleton className='w-42 h-6' />
          ) : (
            <button
              type='button'
              className={cx(
                'w-full text-lg transition-colors overflow-hidden text-ellipsis whitespace-nowrap',
                isReadOnly
                  ? 'text-muted-foreground cursor-default'
                  : 'cursor-pointer hover:text-muted-foreground'
              )}
              onClick={() => !isReadOnly && setIsEditingTitle(true)}
            >
              {title}
            </button>
          )}
        </div>
      </div>

      <div className='flex items-center gap-2'>
        <Button variant='secondary' onClick={handleCopyLink} className='flex items-center gap-2'>
          {copied ? <RiCheckLine className='h-4 w-4' /> : <RiEditLine className='h-4 w-4' />}
          {copied ? 'Copied!' : 'Share Link'}
          {/* <Shortcut cmd _key='S' variant='dark' /> */}
        </Button>

        {!isReadOnly ? (
          <Button
            variant='destructive'
            onClick={() => setIsEndInterviewOpen(true)}
            icon={RiCloseLine}
            disabled={isEndingRoom}
          >
            End Interview
            {/* <Shortcut cmd _key='E' /> */}
          </Button>
        ) : (
          <>
            <Link to='/room/$roomId/playback' params={{ roomId: room.id }}>
              <Button icon={RiPlayLine}>Watch playback</Button>
            </Link>
            <Link to='/' className='flex items-center gap-2'>
              <Button variant='secondary' icon={RiCornerDownLeftLine}>
                Back to Home
              </Button>
            </Link>
          </>
        )}
      </div>

      <Dialog open={isEndInterviewOpen} onOpenChange={setIsEndInterviewOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>End Interview</DialogTitle>
            <DialogDescription>
              Are you sure you want to end this interview? This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant='secondary'
              onClick={() => setIsEndInterviewOpen(false)}
              icon={RiCloseLine}
            >
              Cancel
            </Button>
            <Button
              variant='destructive'
              onClick={handleEndInterview}
              icon={RiCheckLine}
              isLoading={isEndingRoom}
            >
              End Interview
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/*  
      <Dialog open={isFeedbackOpen} onOpenChange={setIsFeedbackOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send Feedback</DialogTitle>
            <DialogDescription>
              Help us improve by sharing your feedback or reporting issues.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            placeholder='Describe your feedback or issue...'
            value={feedbackMessage}
            onChange={(e) => setFeedbackMessage(e.target.value)}
            rows={4}
          />
          <DialogFooter>
            <Button
              variant='secondary'
              onClick={() => setIsFeedbackOpen(false)}
              icon={RiCloseLine}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSendFeedback}
              disabled={!feedbackMessage.trim()}
              icon={RiSendPlaneLine}
            >
              Send Feedback
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={isResetOpen} onOpenChange={setIsResetOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset Room</DialogTitle>
            <DialogDescription>
              This will reset all code, instructions, and whiteboard content.
              This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant='secondary'
              onClick={() => setIsResetOpen(false)}
              icon={RiCloseLine}
            >
              Cancel
            </Button>
            <Button
              variant='destructive'
              onClick={handleResetRoom}
              icon={RiRefreshLine}
            >
              Reset Room
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog> */}
    </div>
  );
};
