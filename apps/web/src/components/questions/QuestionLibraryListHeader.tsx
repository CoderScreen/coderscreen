import { Button } from '@coderscreen/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@coderscreen/ui/dialog';
import { SmallHeader } from '@coderscreen/ui/heading';
import { MutedText } from '@coderscreen/ui/typography';
import { RiAddLine, RiLightbulbLine } from '@remixicon/react';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { TemplatePicker } from '@/components/questions/TemplatePicker';
import { useCopyTemplate } from '@/query/questionLibrary.query';

export function QuestionLibraryListHeader() {
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const { copyTemplate } = useCopyTemplate();

  return (
    <div className='flex items-center justify-between py-4'>
      <div className='flex flex-col'>
        <SmallHeader>Question Library</SmallHeader>
        <MutedText>Manage your reusable coding questions</MutedText>
      </div>

      <div className='flex items-center gap-2'>
        <Button variant='secondary' icon={RiLightbulbLine} onClick={() => setTemplatesOpen(true)}>
          Browse templates
        </Button>
        <Link to='/questions/new'>
          <Button icon={RiAddLine}>New Question</Button>
        </Link>
      </div>

      <Dialog open={templatesOpen} onOpenChange={setTemplatesOpen}>
        <DialogContent className='sm:max-w-4xl'>
          <DialogHeader>
            <DialogTitle>Question templates</DialogTitle>
            <DialogDescription>
              Ready-made questions with test cases. Adding one puts your own copy in your questions,
              so you can edit it.
            </DialogDescription>
          </DialogHeader>
          <TemplatePicker
            actionLabel='Add to my questions'
            onUse={(template) => copyTemplate(template.id)}
          />
          <DialogFooter>
            <Button variant='secondary' onClick={() => setTemplatesOpen(false)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
